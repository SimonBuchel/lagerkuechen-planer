import { fail, redirect } from '@sveltejs/kit';
import { takeContinue } from '$lib/server/continue';
import type { Actions, PageServerLoad } from './$types';
import { isConfigured } from '$lib/server/env';
import { clientKey, RateLimiter } from '$lib/server/ratelimit';
import { sessionEmail, startSession } from '$lib/server/session';
import { registerWithPassword } from '$lib/server/credentials';
import { MIN_PASSWORD_LENGTH, checkPassword, passwordMessage } from '$lib/server/passwords';
import { EMAIL_PATTERN } from '$lib/auth/email';

/** Registration writes rows and hashes at OWASP cost; five an hour is plenty. */
const limiter = new RateLimiter({ limit: 5, windowMs: 60 * 60_000 });

export const load: PageServerLoad = ({ cookies }) => {
	if (sessionEmail(cookies)) redirect(303, takeContinue(cookies));
	return {
		ready: isConfigured.auth && isConfigured.database,
		googleConfigured: isConfigured.google,
		/**
		 * Handed down rather than imported: lib/server never reaches the
		 * browser, and a second copy of the number would drift from the one
		 * the server actually enforces.
		 */
		minPasswordLength: MIN_PASSWORD_LENGTH
	};
};

export const actions: Actions = {
	default: async ({ request, getClientAddress, cookies }) => {
		const form = await request.formData();
		const email = String(form.get('email') ?? '').trim();
		const password = String(form.get('passwort') ?? '');
		const repeat = String(form.get('passwort2') ?? '');

		if (!EMAIL_PATTERN.test(email)) {
			return fail(400, { error: 'Bitte eine gültige E-Mail-Adresse eingeben.', email });
		}
		const problem = checkPassword(password);
		if (problem) return fail(400, { error: passwordMessage(problem), email });
		if (password !== repeat) {
			return fail(400, { error: 'Die beiden Passwörter stimmen nicht überein.', email });
		}
		if (!isConfigured.auth || !isConfigured.database) {
			return fail(503, {
				error: 'Die Registrierung ist auf diesem Server noch nicht bereit.',
				email
			});
		}
		if (!limiter.check(clientKey(request, getClientAddress)).allowed) {
			return fail(429, { error: 'Zu viele Registrierungen. Bitte in einer Stunde erneut.', email });
		}

		const result = await registerWithPassword(email, password);
		if (!result.ok) {
			if (result.reason === 'taken') {
				// A registration form has to say this: doing nothing would leave
				// somebody staring at a form that never works, and letting it
				// through would hand over somebody else's camps. The sign-in
				// form, where a stranger would actually go fishing, says nothing.
				return fail(409, {
					error: 'Für diese Adresse gibt es schon ein Konto. Melde dich an.',
					email
				});
			}
			return fail(503, {
				error: 'Die Registrierung ist auf diesem Server noch nicht bereit.',
				email
			});
		}

		startSession(cookies, result.account.email);
		// An invitation link sends people here first; this is how they get
		// back to it instead of landing on a camp list that means nothing yet.
		redirect(303, takeContinue(cookies));
	}
};
