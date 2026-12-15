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
import {
	addMember,
	campNameFor,
	inviteToCamp,
	listInvitations,
	listMembers
} from '$lib/server/camps';
import { sendCampInvitation } from '$lib/server/mail';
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
	if (!result.ok) {
		return result.error === 'no-database'
			? noDatabase()
			: json({ error: 'Lager nicht gefunden.' }, { status: 404 });
	}
	// Invitations ride along: a team list that shows only the people who
	// already said yes is a list somebody invites the same person twice from.
	const pending = await listInvitations(account.value.id, params.id);
	return json({ members: result.value, invitations: pending.ok ? pending.value : [] });
};

/**
 * Invites an address with no account, and reports the link.
 *
 * The link comes back to the inviter as well as going out by mail. Mail is
 * not configured everywhere (and a mail that silently fails looks exactly
 * like one that arrived), so the person who clicked «Hinzufügen» can always
 * pass the link on themselves.
 */
async function inviteInstead(
	accountId: string,
	campId: string,
	email: string,
	role: unknown,
	url: URL
) {
	const invited = await inviteToCamp(accountId, campId, email, isCampRole(role) ? role : 'kueche');
	if (!invited.ok) {
		return invited.error === 'no-database'
			? noDatabase()
			: json({ error: 'Lager nicht gefunden.' }, { status: 404 });
	}
	const link = new URL(`/einladung/${invited.value.key}`, url.origin).toString();
	const camp = await campNameFor(campId);
	const mail = await sendCampInvitation(email, camp.name, camp.inviter, link);
	return json(
		{
			invitation: { id: invited.value.id, email: invited.value.email, role: invited.value.role },
			link,
			mailed: mail.sent
		},
		{ status: 201 }
	);
}

export const POST: RequestHandler = async ({ cookies, params, request, getClientAddress, url }) => {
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
			// No account yet — so invite instead of refusing. Telling somebody
			// «die Person muss sich zuerst selbst anmelden» means they have to
			// write that mail by hand, which is the mail this app should be
			// sending.
			return inviteInstead(account.value.id, params.id, email, role, url);
		case 'already-member':
			return json({ error: 'Diese Person ist bereits dabei.' }, { status: 409 });
		default:
			// 'not-owner' and 'not-found' answer the same, so that a member
			// cannot tell "not yours to share" from "no such camp".
			return json({ error: 'Lager nicht gefunden.' }, { status: 404 });
	}
};
