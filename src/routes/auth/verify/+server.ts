import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { config, isConfigured } from '$lib/server/env';
import { verifyMagicToken } from '$lib/auth/token';
import { consumeLoginChallenge, findOrCreateAccount } from '$lib/server/accounts';
import { startSession } from '$lib/server/session';

/** A rejected link sends the user back with a reason they can act on. */
const BACK: Record<string, string> = {
	unknown: '/login?fehler=link',
	'wrong-email': '/login?fehler=link',
	'already-used': '/login?fehler=benutzt',
	expired: '/login?fehler=abgelaufen'
};

/**
 * Verifies a magic link and signs the user in.
 *
 * Three things must hold: the signature, the token's own expiry, and — when
 * there is a database — an unspent challenge row. The row is what makes the
 * link single-use; without it a link found in a mailbox or a browser history
 * would work for its whole lifetime.
 */
export const GET: RequestHandler = async ({ url, cookies }) => {
	if (!isConfigured.auth) redirect(303, '/login');

	const result = verifyMagicToken(url.searchParams.get('token') ?? '', config.authSecret);
	if (!result.valid) {
		redirect(303, result.reason === 'expired' ? '/login?fehler=abgelaufen' : '/login?fehler=link');
	}

	const spent = await consumeLoginChallenge(result.challengeId, result.email);
	if (!spent.ok) redirect(303, BACK[spent.reason] ?? '/login?fehler=link');

	// Create the account on first sign-in. A deployment without a database
	// returns null here, and the session still works -- it just has nowhere
	// to store camps, which the camp endpoints report on their own.
	await findOrCreateAccount(result.email);

	startSession(cookies, result.email);
	redirect(303, '/meine-lager');
};
