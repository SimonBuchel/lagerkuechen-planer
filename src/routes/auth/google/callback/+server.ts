/**
 * Where Google sends the browser back.
 *
 * Every failure ends at /login with a short reason. None of them says
 * whether the address is known here: the person is told the sign-in did not
 * work, not who does or does not have an account.
 */

import { redirect, type RequestHandler } from '@sveltejs/kit';
import { isConfigured } from '$lib/server/env';
import { STATE_COOKIE, VERIFIER_COOKIE, exchangeCode, readCallback } from '$lib/server/google';
import { signInWithGoogle } from '$lib/server/credentials';
import { startSession } from '$lib/server/session';

export const GET: RequestHandler = async ({ cookies, url }) => {
	const state = cookies.get(STATE_COOKIE);
	const verifier = cookies.get(VERIFIER_COOKIE);
	// Spent either way: a verifier that survives one attempt can be replayed.
	cookies.delete(STATE_COOKIE, { path: '/' });
	cookies.delete(VERIFIER_COOKIE, { path: '/' });

	if (!isConfigured.google) redirect(303, '/login?fehler=google-aus');
	if (!state || !verifier) redirect(303, '/login?fehler=google-abgelaufen');

	const callback = readCallback(url, state);
	if (!callback.ok) {
		redirect(303, callback.reason === 'denied' ? '/login' : '/login?fehler=google');
	}

	const exchanged = await exchangeCode(callback.code, verifier);
	if (!exchanged.ok) redirect(303, '/login?fehler=google');

	const account = await signInWithGoogle(exchanged.identity);
	if (!account) redirect(303, '/login?fehler=google-unbestaetigt');

	startSession(cookies, account.email);
	redirect(303, '/meine-lager');
};
