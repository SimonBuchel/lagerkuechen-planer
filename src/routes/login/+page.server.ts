import { fail, redirect } from '@sveltejs/kit';
import { takeContinue } from '$lib/server/continue';
import type { Actions, PageServerLoad } from './$types';
import { isConfigured } from '$lib/server/env';
import { clientKey, RateLimiter } from '$lib/server/ratelimit';
import { sessionEmail, startSession } from '$lib/server/session';
import { signInWithPassword } from '$lib/server/credentials';
import { EMAIL_PATTERN } from '$lib/auth/email';

/**
 * Password attempts mail nobody, so this is the limit that matters against
 * guessing. Ten a quarter-hour leaves room for somebody who keeps mistyping
 * and no room for working through a list.
 */
const limiter = new RateLimiter({ limit: 10, windowMs: 15 * 60_000 });

/** Why an attempt failed, in words that do not confirm an address. */
const ERRORS: Record<string, string> = {
	google: 'Die Anmeldung mit Google hat nicht geklappt. Versuch es nochmals.',
	'google-aus': 'Anmeldung mit Google ist auf diesem Server nicht eingerichtet.',
	'google-abgelaufen': 'Die Anmeldung mit Google hat zu lange gedauert. Nochmals versuchen.',
	'google-unbestaetigt':
		'Diese Google-Adresse ist bei Google nicht bestätigt. Bestätige sie dort zuerst.',
	link: 'Dieser Link ist ungültig. Fordere unten einen neuen an.',
	abgelaufen: 'Dieser Link ist abgelaufen. Fordere einen neuen an.',
	benutzt: 'Dieser Link wurde bereits verwendet. Fordere einen neuen an.'
};

export const load: PageServerLoad = ({ cookies, url }) => {
	if (sessionEmail(cookies)) redirect(303, takeContinue(cookies));
	return {
		ready: isConfigured.auth && isConfigured.database,
		authConfigured: isConfigured.auth,
		/** The Google button is not rendered at all without a client. */
		googleConfigured: isConfigured.google,
		error: ERRORS[url.searchParams.get('fehler') ?? ''] ?? null,
		/** Set after registering or resetting, so the page can say "now sign in". */
		hinweis: url.searchParams.get('hinweis')
	};
};

export const actions: Actions = {
	default: async ({ request, getClientAddress, cookies }) => {
		const form = await request.formData();
		const email = String(form.get('email') ?? '').trim();
		const password = String(form.get('passwort') ?? '');

		if (!EMAIL_PATTERN.test(email) || password.length === 0) {
			return fail(400, { error: 'Bitte E-Mail und Passwort eingeben.', email });
		}
		if (!isConfigured.auth || !isConfigured.database) {
			return fail(503, { error: 'Die Anmeldung ist auf diesem Server noch nicht bereit.', email });
		}
		if (!limiter.check(clientKey(request, getClientAddress)).allowed) {
			return fail(429, { error: 'Zu viele Versuche. Bitte in 15 Minuten erneut.', email });
		}

		const result = await signInWithPassword(email, password);
		if (!result.ok) {
			// One message for "no such account" and for "wrong password". The
			// difference between them is a way to find out who has signed up.
			return fail(400, { error: 'E-Mail oder Passwort stimmt nicht.', email });
		}

		startSession(cookies, result.account.email);
		// An invitation link sends people here first; this is how they get
		// back to it instead of landing on a camp list that means nothing yet.
		redirect(303, takeContinue(cookies));
	}
};
