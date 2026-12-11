/**
 * POST /api/ecamp/login  { identifier, password } — **legacy**.
 *
 * Passes the user's credentials straight through to eCamp once, keeps only the
 * returned session (sealed httpOnly cookie on our domain) and answers with the
 * camps the user can access. The password is never logged or stored.
 *
 * @deprecated Superseded by `/api/ecamp/oauth/start`. Asking a user for
 * another service's password is a pattern to retire, and eCamp's own proof of
 * concept disables this grant. This route stays only until eCamp issues a
 * client id, and it is unreachable unless `ECAMP_DIRECT_IMPORT=1`.
 */

import { json, type RequestHandler } from '@sveltejs/kit';
import { fetchCamps, login } from '$lib/ecamp/client';
import { config } from '$lib/server/env';
import { ecampDisabled, errorResponse, writeSession } from '../_session';
import { clientKey, RateLimiter } from '$lib/server/ratelimit';

/**
 * Deliberately strict: this endpoint forwards credentials to a third party, so
 * it must never become a convenient place to guess passwords. A person signing
 * in needs one or two attempts.
 */
const loginLimiter = new RateLimiter({ limit: 5, windowMs: 15 * 60_000 });

export const POST: RequestHandler = async ({ request, cookies, getClientAddress, locals }) => {
	const disabled = ecampDisabled();
	if (disabled) return disabled;

	const quota = loginLimiter.check(clientKey(request, getClientAddress));
	if (!quota.allowed) {
		return json(
			{ error: 'Zu viele Anmeldeversuche. Bitte später erneut versuchen.' },
			{ status: 429, headers: { 'retry-after': String(quota.retryAfterSeconds) } }
		);
	}

	let body: { identifier?: unknown; password?: unknown };
	try {
		body = await request.json();
	} catch {
		return json({ error: 'Ungültige Anfrage.' }, { status: 400 });
	}
	const identifier = typeof body.identifier === 'string' ? body.identifier.trim() : '';
	const password = typeof body.password === 'string' ? body.password : '';
	if (!identifier || !password) {
		return json({ error: 'Bitte eCamp-E-Mail und Passwort eingeben.' }, { status: 400 });
	}

	try {
		const jwt = await login(config.ecampApiBase, identifier, password);
		await writeSession(cookies, { kind: 'legacy', jwt });
		const camps = await fetchCamps(config.ecampApiBase, { kind: 'cookie', jwt });
		return json({ camps });
	} catch (err) {
		return errorResponse(err, cookies, locals.locale);
	}
};
