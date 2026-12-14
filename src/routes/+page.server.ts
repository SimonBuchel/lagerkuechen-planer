import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { isConfigured } from '$lib/server/env';
import { sessionEmail } from '$lib/server/session';

/**
 * The front door, which is not a door anyone walks past.
 *
 * Signed in, the camp list is the home page, the way eCamp's is. Signed out,
 * there is nothing here at all: straight to the sign-in page. The app plans
 * camps for people who are already organising one — a stranger has nothing
 * to read here, and the landing page it used to show was one more surface
 * holding the same claims.
 *
 * The gate only closes when sign-in actually works. A deployment without
 * `AUTH_SECRET` cannot authenticate anybody, so redirecting there would send
 * every visitor — the operator trying to fix it included — to a login page
 * that cannot let them in. There the old landing page still shows, with its
 * "start without an account" route.
 */
export const load: PageServerLoad = ({ cookies }) => {
	if (!isConfigured.auth) return { gated: false };
	if (sessionEmail(cookies)) redirect(303, '/meine-lager');
	redirect(303, '/login');
};
