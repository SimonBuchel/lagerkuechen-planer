/**
 * `GET|POST /api/camps/<id>/members` — who may plan this camp.
 *
 * Like eCamp, a camp is shared by naming the address somebody already signed
 * up with. Only existing accounts can be added: an invitation to an address
 * with no account would have to travel by mail, and an undeliverable one
 * looks from here exactly like a delivered one.
 *
 * Only the owner may add. A camp the caller cannot see is reported as
 * missing rather than forbidden — "this id exists but is not yours" is
 * itself information.
 */

import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { addMember, listMembers } from '$lib/server/camps';
import { isCampRole } from '$lib/camps/roles';
import { clientKey, RateLimiter } from '$lib/server/ratelimit';
import { noDatabase, readJsonBody, requireAccount } from '../../_guard';

// Adding somebody is also an address probe: a caller could learn which
// addresses have an account here. Ten a minute leaves normal use untouched
// and makes enumeration pointless.
const limiter = new RateLimiter({ limit: 10, windowMs: 60_000 });

export const GET: RequestHandler = async ({ cookies, params }) => {
	const account = await requireAccount(cookies);
	if (!account.ok) return account.response;

	const result = await listMembers(account.value.id, params.id);
	if (result.ok) return json({ members: result.value });
	return result.error === 'no-database'
		? noDatabase()
		: json({ error: 'Lager nicht gefunden.' }, { status: 404 });
};

export const POST: RequestHandler = async ({ cookies, params, request, getClientAddress }) => {
	if (!limiter.check(clientKey(request, getClientAddress)).allowed) {
		return json({ error: 'Zu viele Anfragen. Bitte kurz warten.' }, { status: 429 });
	}

	const account = await requireAccount(cookies);
	if (!account.ok) return account.response;

	const body = await readJsonBody(request);
	if (!body.ok) return body.response;

	const email = (body.value as { email?: unknown } | null)?.email;
	if (typeof email !== 'string' || !email.includes('@') || email.length > 254) {
		return json({ error: 'Bitte eine gültige E-Mail-Adresse angeben.' }, { status: 400 });
	}

	const role = (body.value as { role?: unknown } | null)?.role;
	const result = await addMember(
		account.value.id,
		params.id,
		email,
		isCampRole(role) ? role : 'kueche'
	);
	if (result.ok) return json({ member: result.value }, { status: 201 });

	switch (result.error) {
		case 'no-database':
			return noDatabase();
		case 'no-account':
			return json(
				{ error: 'Zu dieser Adresse gibt es noch kein Konto. Sie muss sich zuerst anmelden.' },
				{ status: 404 }
			);
		case 'already-member':
			return json({ error: 'Diese Person ist bereits dabei.' }, { status: 409 });
		default:
			// 'not-owner' and 'not-found' answer the same, so that a member
			// cannot tell "not yours to share" from "no such camp".
			return json({ error: 'Lager nicht gefunden.' }, { status: 404 });
	}
};
