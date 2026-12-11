/**
 * Who is signed in (Phase 5).
 *
 * The session is the same HMAC-signed token as the magic link, with a longer
 * lifetime: the signature is what makes it trustworthy, so there is no server
 * state to look up and no second scheme to get wrong. It is read once per
 * request in `hooks.server.ts` and put on `locals`.
 */

import type { Cookies } from '@sveltejs/kit';
import { config, isConfigured } from './env';
import { signMagicToken, verifyMagicToken } from '$lib/auth/token';

export const SESSION_COOKIE = 'lk_session';

/** Thirty days: long enough that a leader is not signed out mid-camp. */
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

/** The signed-in address, or `null`. Never throws on a malformed cookie. */
export function sessionEmail(cookies: Cookies): string | null {
	if (!isConfigured.auth) return null;
	const token = cookies.get(SESSION_COOKIE);
	if (!token) return null;
	const result = verifyMagicToken(token, config.authSecret);
	return result.valid ? result.email : null;
}

/** Signs `email` in. */
export function startSession(cookies: Cookies, email: string): void {
	cookies.set(SESSION_COOKIE, signMagicToken(email, config.authSecret, SESSION_TTL_SECONDS), {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		// Only localhost is served over plain HTTP; everywhere else this is a
		// secure cookie, so it never travels in the clear.
		secure: !config.baseUrl.startsWith('http://localhost'),
		maxAge: SESSION_TTL_SECONDS
	});
}

/** Signs out. */
export function endSession(cookies: Cookies): void {
	cookies.delete(SESSION_COOKIE, { path: '/' });
}
