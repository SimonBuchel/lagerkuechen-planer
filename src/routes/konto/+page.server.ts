import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { isConfigured } from '$lib/server/env';
import { createCheckoutSession } from '$lib/server/payments';
import { endSession, sessionEmail } from '$lib/server/session';
import { readDisplayName, writeDisplayName } from '$lib/server/accounts';

export const load: PageServerLoad = async ({ cookies }) => {
	const email = sessionEmail(cookies);
	return {
		email,
		// What the people on a shared camp see instead of this address.
		displayName: email ? await readDisplayName(email) : null,
		authConfigured: isConfigured.auth,
		paymentsConfigured: isConfigured.payments
	};
};

export const actions: Actions = {
	logout: ({ cookies }) => {
		endSession(cookies);
		redirect(303, '/');
	},

	name: async ({ cookies, request }) => {
		const email = sessionEmail(cookies);
		if (!email) redirect(303, '/login');
		const form = await request.formData();
		const value = form.get('displayName');
		if (typeof value !== 'string') return { nameError: 'Ungültige Eingabe.' };
		const saved = await writeDisplayName(email, value);
		return saved ? { nameSaved: true } : { nameError: 'Speichern nicht möglich.' };
	},

	checkout: async ({ cookies }) => {
		const email = sessionEmail(cookies);
		if (!email) redirect(303, '/login');
		const res = await createCheckoutSession(email);
		if (res.url) redirect(303, res.url);
		return { checkoutError: res.error ?? 'Zahlung nicht möglich.' };
	}
};
