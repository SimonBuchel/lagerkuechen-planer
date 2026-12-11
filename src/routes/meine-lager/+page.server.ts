import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { isConfigured } from '$lib/server/env';
import { sessionEmail } from '$lib/server/session';
import { findOrCreateAccount } from '$lib/server/accounts';
import { listCamps } from '$lib/server/camps';

/**
 * The camp list is rendered on the server, so it is there on first paint
 * rather than appearing after a round trip. The same data is available from
 * `/api/camps` for the saving and deleting the page does afterwards.
 */
export const load: PageServerLoad = async ({ cookies }) => {
	const email = sessionEmail(cookies);
	if (!email) redirect(303, '/login');

	const account = await findOrCreateAccount(email);
	if (!account) {
		// Signed in, but this deployment stores nothing. Say so plainly
		// instead of showing an empty list that silently never fills.
		return { email, camps: [], databaseConfigured: false, authConfigured: isConfigured.auth };
	}

	const result = await listCamps(account.id);
	return {
		email,
		camps: result.ok ? result.value : [],
		databaseConfigured: true,
		authConfigured: isConfigured.auth
	};
};
