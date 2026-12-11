/** GET /api/ecamp/camps — camps and periods for the current eCamp session. */

import { json, type RequestHandler } from '@sveltejs/kit';
import { fetchCamps } from '$lib/ecamp/client';
import { config } from '$lib/server/env';
import { ecampDisabled, errorResponse, requireAuth } from '../_session';

export const GET: RequestHandler = async ({ cookies, fetch, locals }) => {
	const disabled = ecampDisabled();
	if (disabled) return disabled;

	try {
		const auth = await requireAuth(cookies, fetch);
		return json({ camps: await fetchCamps(config.ecampApiBase, auth) });
	} catch (err) {
		return errorResponse(err, cookies, locals.locale);
	}
};
