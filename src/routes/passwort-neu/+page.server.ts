import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { config, isConfigured } from '$lib/server/env';
import { verifyMagicToken } from '$lib/auth/token';
import { consumeLoginChallenge, findAccount } from '$lib/server/accounts';
import { setPassword } from '$lib/server/credentials';
import { checkPassword, passwordMessage, MIN_PASSWORD_LENGTH } from '$lib/server/passwords';
import { sessionEmail } from '$lib/server/session';

/**
 * The page behind a reset link.
 *
 * The token is verified on load so a dead link says so immediately rather
 * than after somebody has typed a new password twice -- but it is spent only
 * on submit, so merely opening the mail (which some clients do by prefetching
 * links) does not burn it.
 */
export const load: PageServerLoad = ({ cookies, url }) => {
	if (sessionEmail(cookies)) redirect(303, '/konto');
	const token = url.searchParams.get('token') ?? '';
	if (!isConfigured.auth) redirect(303, '/login?fehler=link');

	const result = verifyMagicToken(token, config.authSecret, new Date(), 'reset');
	if (!result.valid) {
		redirect(303, `/login?fehler=${result.reason === 'expired' ? 'abgelaufen' : 'link'}`);
	}
	return { token, email: result.email, minPasswordLength: MIN_PASSWORD_LENGTH };
};

export const actions: Actions = {
	default: async ({ request }) => {
		const form = await request.formData();
		const token = String(form.get('token') ?? '');
		const password = String(form.get('passwort') ?? '');
		const repeat = String(form.get('passwort2') ?? '');

		const problem = checkPassword(password);
		if (problem) return fail(400, { error: passwordMessage(problem) });
		if (password !== repeat) {
			return fail(400, { error: 'Die beiden Passwörter stimmen nicht überein.' });
		}
		if (!isConfigured.auth) return fail(503, { error: 'Auf diesem Server nicht eingerichtet.' });

		const result = verifyMagicToken(token, config.authSecret, new Date(), 'reset');
		if (!result.valid) {
			redirect(303, `/login?fehler=${result.reason === 'expired' ? 'abgelaufen' : 'link'}`);
		}

		// Spend the link before changing anything. A reset mail that keeps
		// working is a standing key to the account for anyone who later reads
		// that inbox.
		if (result.challengeId) {
			const spent = await consumeLoginChallenge(result.challengeId, result.email);
			if (!spent) redirect(303, '/login?fehler=benutzt');
		}

		const account = await findAccount(result.email);
		if (!account) {
			// No account behind a validly signed token means the account was
			// deleted in the meantime. Say nothing specific.
			redirect(303, '/login?fehler=link');
		}
		if (!(await setPassword(account.id, password))) {
			return fail(503, { error: 'Das Passwort konnte nicht gespeichert werden.' });
		}

		// Deliberately no session: whoever reset the password proves it by
		// signing in with it, and a hijacked reset link should not also hand
		// over a logged-in browser.
		redirect(303, '/login?hinweis=passwort-neu');
	}
};
