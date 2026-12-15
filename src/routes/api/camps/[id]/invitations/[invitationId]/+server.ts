/**
 * `DELETE /api/camps/<id>/invitations/<invitationId>` — take an invitation
 * back. The link in the mail stops working the moment this returns.
 */

import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { withdrawInvitation } from '$lib/server/camps';
import { noDatabase, requireAccount } from '../../../_guard';

export const DELETE: RequestHandler = async ({ cookies, params }) => {
	const account = await requireAccount(cookies);
	if (!account.ok) return account.response;

	const result = await withdrawInvitation(account.value.id, params.id, params.invitationId);
	if (result.ok) return json({ removed: true });
	return result.error === 'no-database'
		? noDatabase()
		: json({ error: 'Nicht gefunden.' }, { status: 404 });
};
