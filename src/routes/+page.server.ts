import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { isConfigured } from '$lib/server/env';
import { sessionEmail } from '$lib/server/session';

/**
 * The front door.
 *
 * Signed in, there is nothing to read here — the camp list is the home page,
 * the way eCamp's is. Signed out, the landing page makes the case and sends
 * people to sign in.
 *
 * The gate only closes when sign-in actually works. A deployment without
 * `AUTH_SECRET` cannot authenticate anybody, so demanding a login there would
 * lock out every visitor, including the operator trying to fix it. There the
 * landing page keeps its "start without an account" route, which is also how
 * the planner is used before anyone signs up.
 */
export const load: PageServerLoad = ({ cookies }) => {
	if (!isConfigured.auth) return { gated: false };
	if (sessionEmail(cookies)) redirect(303, '/meine-lager');
	return { gated: true };
};
