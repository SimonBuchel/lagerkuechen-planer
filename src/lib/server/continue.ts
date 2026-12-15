/**
 * «Nach dem Anmelden hierhin zurück.»
 *
 * An invitation link is the reason this exists: somebody with no account
 * detours through the registration form, and landing on «Meine Lager»
 * afterwards means digging the mail back out of the inbox.
 *
 * A cookie rather than a `?weiter=` parameter. The parameter version is the
 * classic open redirect — a sign-in page that hands the freshly signed-in
 * visitor to a look-alike site — because anybody can write one into a link.
 * This cookie is only ever set by our own pages, from their own path, and
 * the value is checked again on the way out.
 */

import type { Cookies } from '@sveltejs/kit';
import { continueTo } from '$lib/auth/continue-to';

const KEY = 'weiter';

/** Short-lived: it covers one sign-up, not a session. */
const MAX_AGE = 30 * 60;

export function rememberContinue(cookies: Cookies, path: string): void {
	cookies.set(KEY, path, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: process.env.NODE_ENV === 'production',
		maxAge: MAX_AGE
	});
}

/** Where to go now, clearing the note so it cannot fire twice. */
export function takeContinue(cookies: Cookies): string {
	const raw = cookies.get(KEY) ?? null;
	if (raw !== null) cookies.delete(KEY, { path: '/' });
	return continueTo(raw);
}
