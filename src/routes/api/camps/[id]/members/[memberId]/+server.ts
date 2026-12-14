/**
 * `DELETE /api/camps/<id>/members/<accountId>` — take somebody off a camp.
 *
 * The owner may remove anybody. Anybody may remove themselves, which is how
 * you leave a camp you were added to by mistake. The owner is not a row here
 * and so cannot be removed at all.
 */

import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { removeMember } from '$lib/server/camps';
import { noDatabase, requireAccount } from '../../../_guard';

export const DELETE: RequestHandler = async ({ cookies, params }) => {
	const account = await requireAccount(cookies);
	if (!account.ok) return account.response;

	const result = await removeMember(account.value.id, params.id, params.memberId);
	if (result.ok) return json({ removed: true });
	return result.error === 'no-database'
		? noDatabase()
		: json({ error: 'Nicht gefunden.' }, { status: 404 });
};
