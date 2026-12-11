/**
 * POST /api/ecamp/logout — forgets the eCamp session on our side.
 *
 * Intentionally *not* behind the feature flag: if the direct import is turned
 * off while someone still holds a session cookie, they must still be able to
 * get rid of it.
 */

import { json, type RequestHandler } from '@sveltejs/kit';
import { clearSession } from '../_session';

export const POST: RequestHandler = async ({ cookies }) => {
	clearSession(cookies);
	return json({ ok: true });
};
