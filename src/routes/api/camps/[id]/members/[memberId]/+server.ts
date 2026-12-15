/**
 * `PATCH|DELETE /api/camps/<id>/members/<accountId>` — one person's place
 * on a camp.
 *
 * The owner may remove anybody. Anybody may remove themselves, which is how
 * you leave a camp you were added to by mistake. The owner is not a row here
 * and so cannot be removed at all.
 */

import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { removeMember, setMemberRole } from '$lib/server/camps';
import { isCampRole } from '$lib/camps/roles';
import { noDatabase, readJsonBody, requireAccount } from '../../../_guard';

/** Changes a member's role. Only the owner and «leitung» may. */
export const PATCH: RequestHandler = async ({ cookies, params, request }) => {
	const account = await requireAccount(cookies);
	if (!account.ok) return account.response;

	const body = await readJsonBody(request);
	if (!body.ok) return body.response;

	const role = (body.value as { role?: unknown } | null)?.role;
	if (!isCampRole(role)) return json({ error: 'Unbekannte Rolle.' }, { status: 400 });

	const result = await setMemberRole(account.value.id, params.id, params.memberId, role);
	if (result.ok) return json({ role });
	switch (result.error) {
		case 'no-database':
			return noDatabase();
		case 'not-owner':
			return json({ error: 'Nur die Lagerleitung darf Rollen ändern.' }, { status: 403 });
		default:
			return json({ error: 'Nicht gefunden.' }, { status: 404 });
	}
};

export const DELETE: RequestHandler = async ({ cookies, params }) => {
	const account = await requireAccount(cookies);
	if (!account.ok) return account.response;

	const result = await removeMember(account.value.id, params.id, params.memberId);
	if (result.ok) return json({ removed: true });
	return result.error === 'no-database'
		? noDatabase()
		: json({ error: 'Nicht gefunden.' }, { status: 404 });
};
