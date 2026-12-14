/**
 * Starts "sign in with Google".
 *
 * The PKCE verifier and the state are kept in short-lived, httpOnly cookies
 * rather than in the database: they are worthless to anyone who cannot also
 * read this browser's cookies, and a failed sign-in should not leave a row
 * behind to clean up.
 */

import { redirect, type RequestHandler } from '@sveltejs/kit';
import { isConfigured } from '$lib/server/env';
import {
	OAUTH_TTL_SECONDS,
	STATE_COOKIE,
	VERIFIER_COOKIE,
	authorizationUrl,
	createPkcePair,
	randomState
} from '$lib/server/google';

export const GET: RequestHandler = ({ cookies, url }) => {
	if (!isConfigured.google) redirect(303, '/login?fehler=google-aus');

	const state = randomState();
	const { verifier, challenge } = createPkcePair();
	const options = {
		path: '/',
		httpOnly: true,
		sameSite: 'lax' as const,
		secure: url.protocol === 'https:',
		maxAge: OAUTH_TTL_SECONDS
	};
	cookies.set(STATE_COOKIE, state, options);
	cookies.set(VERIFIER_COOKIE, verifier, options);

	// A hint only: Google still shows the account chooser.
	const hint = url.searchParams.get('email') ?? undefined;
	redirect(303, authorizationUrl({ state, challenge, loginHint: hint }));
};
