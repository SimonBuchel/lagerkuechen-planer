import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { config, isConfigured } from '$lib/server/env';
import { signMagicToken } from '$lib/auth/token';
import { sendMagicLink } from '$lib/server/mail';
import { createLoginChallenge } from '$lib/server/accounts';
import { clientKey, RateLimiter } from '$lib/server/ratelimit';
import { sessionEmail } from '$lib/server/session';

const LINK_TTL_SECONDS = 15 * 60;

/**
 * Sending a login link e-mails a third party, so the limit is tight: five an
 * hour from one address is well past anyone who mislaid the first mail, and
 * it stops the form being used to deliver mail to someone else.
 */
const limiter = new RateLimiter({ limit: 5, windowMs: 60 * 60_000 });

/** Why a sign-in attempt failed, in words that do not confirm an address. */
const LINK_ERRORS: Record<string, string> = {
	link: 'Dieser Login-Link ist ungültig. Fordere unten einen neuen an.',
	benutzt: 'Dieser Login-Link wurde bereits verwendet. Fordere einen neuen an.',
	abgelaufen: 'Dieser Login-Link ist abgelaufen. Fordere einen neuen an.'
};

export const load: PageServerLoad = ({ cookies, url }) => {
	// Already signed in: there is nothing to do on this page.
	if (sessionEmail(cookies)) redirect(303, '/meine-lager');
	return {
		authConfigured: isConfigured.auth,
		linkError: LINK_ERRORS[url.searchParams.get('fehler') ?? ''] ?? null
	};
};

export const actions: Actions = {
	default: async ({ request, getClientAddress }) => {
		const form = await request.formData();
		const email = String(form.get('email') ?? '').trim();
		if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
			return fail(400, { error: 'Bitte eine gültige E-Mail-Adresse eingeben.' });
		}
		if (!isConfigured.auth) {
			return fail(503, { error: 'Login ist noch nicht konfiguriert (AUTH_SECRET fehlt).', email });
		}
		if (!limiter.check(clientKey(request, getClientAddress)).allowed) {
			return fail(429, { error: 'Zu viele Login-Versuche. Bitte in einer Stunde erneut.', email });
		}

		// Recorded first, so the link can be spent exactly once. Without a
		// database there is no row and the link stays valid for its 15 minutes.
		const challengeId = await createLoginChallenge(email, LINK_TTL_SECONDS);
		const token = signMagicToken(
			email,
			config.authSecret,
			LINK_TTL_SECONDS,
			new Date(),
			challengeId ?? undefined
		);
		const link = `${config.baseUrl}/auth/verify?token=${encodeURIComponent(token)}`;
		const res = await sendMagicLink(email, link);
		// In dev (no mail key) the link is logged server-side; never leak it to the client.
		return { sent: true, delivered: res.sent };
	}
};
