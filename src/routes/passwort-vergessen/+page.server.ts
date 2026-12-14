import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { config, isConfigured } from '$lib/server/env';
import { signMagicToken } from '$lib/auth/token';
import { sendPasswordReset } from '$lib/server/mail';
import { createLoginChallenge } from '$lib/server/accounts';
import { clientKey, RateLimiter } from '$lib/server/ratelimit';
import { sessionEmail } from '$lib/server/session';
import { EMAIL_PATTERN } from '$lib/auth/email';

/** An hour: long enough to find the mail, short enough that a stale inbox
 *  copy is not a standing key to the account. */
const RESET_TTL_SECONDS = 60 * 60;

/**
 * This form mails a third party, so the limit is tight: five an hour is well
 * past anyone who mislaid the first mail, and it stops the form being used to
 * deliver mail to somebody else.
 */
const limiter = new RateLimiter({ limit: 5, windowMs: 60 * 60_000 });

export const load: PageServerLoad = ({ cookies }) => {
	if (sessionEmail(cookies)) redirect(303, '/konto');
	return { ready: isConfigured.auth && isConfigured.database };
};

export const actions: Actions = {
	default: async ({ request, getClientAddress }) => {
		const form = await request.formData();
		const email = String(form.get('email') ?? '').trim();
		if (!EMAIL_PATTERN.test(email)) {
			return fail(400, { error: 'Bitte eine gültige E-Mail-Adresse eingeben.' });
		}
		if (!isConfigured.auth) {
			return fail(503, { error: 'Auf diesem Server ist das noch nicht eingerichtet.', email });
		}
		if (!limiter.check(clientKey(request, getClientAddress)).allowed) {
			return fail(429, { error: 'Zu viele Anfragen. Bitte in einer Stunde erneut.', email });
		}

		// Recorded first, so the link can be spent exactly once -- otherwise a
		// reset mail sitting in an old inbox stays usable forever.
		const challengeId = await createLoginChallenge(email, RESET_TTL_SECONDS);
		const token = signMagicToken(
			email,
			config.authSecret,
			RESET_TTL_SECONDS,
			new Date(),
			challengeId ?? undefined,
			'reset'
		);
		const link = `${config.baseUrl}/passwort-neu?token=${encodeURIComponent(token)}`;
		const res = await sendPasswordReset(email, link);
		// The link is never returned to the browser: whoever asked has to be
		// able to read the inbox, which is the whole point.
		return { sent: true, delivered: res.sent };
	}
};
