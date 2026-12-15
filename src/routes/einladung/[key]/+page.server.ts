/**
 * `/einladung/<key>` — the page an invitation link lands on.
 *
 * It explains itself before asking for anything: which camp, who invited
 * you, what you would be able to do. Only then does it ask you to sign in
 * or sign up, and the key survives that detour, so nobody has to find the
 * mail again afterwards.
 */

import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { acceptInvitation, invitationByKey } from '$lib/server/camps';
import { ROLE_HINTS, ROLE_LABELS } from '$lib/camps/roles';
import { sessionEmail } from '$lib/server/session';
import { rememberContinue } from '$lib/server/continue';
import { findAccount } from '$lib/server/accounts';

export const load: PageServerLoad = async ({ cookies, params, url }) => {
	const invitation = await invitationByKey(params.key);
	const email = sessionEmail(cookies);

	// Signed out, this page sends people to the sign-in or the sign-up form.
	// Where to come back to travels in a cookie rather than a `?weiter=`
	// parameter: a redirect target that somebody can write into a link is an
	// open redirect waiting to happen, and this one we set ourselves.
	if (invitation && !email) rememberContinue(cookies, url.pathname);
	return {
		invitation: invitation
			? {
					campName: invitation.campName,
					email: invitation.email,
					roleLabel: ROLE_LABELS[invitation.role],
					roleHint: ROLE_HINTS[invitation.role],
					invitedBy: invitation.invitedBy
				}
			: null,
		signedInAs: email
	};
};

export const actions: Actions = {
	default: async ({ cookies, params }) => {
		const email = sessionEmail(cookies);
		if (!email) return fail(401, { error: 'Bitte zuerst anmelden.' });

		const account = await findAccount(email);
		if (!account) return fail(401, { error: 'Bitte zuerst anmelden.' });

		const result = await acceptInvitation(account.id, params.key);
		if (!result.ok) {
			return fail(410, {
				error: 'Diese Einladung gilt nicht mehr. Bitte lass sie dir neu schicken.'
			});
		}
		redirect(303, '/meine-lager');
	}
};
