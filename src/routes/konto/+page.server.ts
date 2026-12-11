import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { isConfigured } from '$lib/server/env';
import { createCheckoutSession } from '$lib/server/payments';
import { endSession, sessionEmail } from '$lib/server/session';

export const load: PageServerLoad = ({ cookies }) => {
	const email = sessionEmail(cookies);
	return {
		email,
		authConfigured: isConfigured.auth,
		paymentsConfigured: isConfigured.payments
	};
};

export const actions: Actions = {
	logout: ({ cookies }) => {
		endSession(cookies);
		redirect(303, '/');
	},

	checkout: async ({ cookies }) => {
		const email = sessionEmail(cookies);
		if (!email) redirect(303, '/login');
		const res = await createCheckoutSession(email);
		if (res.url) redirect(303, res.url);
		return { checkoutError: res.error ?? 'Zahlung nicht möglich.' };
	}
};
