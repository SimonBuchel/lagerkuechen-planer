/**
 * What every camp endpoint needs before it does anything: a signed-in
 * account, and a request body that is within limits and is really JSON.
 */

import { json } from '@sveltejs/kit';
import type { Cookies } from '@sveltejs/kit';
import { findOrCreateAccount, type Account } from '$lib/server/accounts';
import { sessionEmail } from '$lib/server/session';
import { STATE_LIMITS } from '$lib/storage/camp-state';

/** A ready-made response, or the account that may proceed. */
export type Guarded<T> = { ok: true; value: T } | { ok: false; response: Response };

/** 401 with no detail: whether an address has an account is not public. */
export function unauthorized(): Response {
	return json({ error: 'Nicht angemeldet.' }, { status: 401 });
}

/** 503 when the deployment has no database — a configuration state, not a bug. */
export function noDatabase(): Response {
	return json(
		{
			error:
				'Dieses Deployment speichert keine Lager. Dein Lager bleibt im Browser; ' +
				'du kannst es unter «Konto» exportieren.',
			reason: 'no-database'
		},
		{ status: 503 }
	);
}

/**
 * The account making the request.
 *
 * The row is created on first use rather than at sign-in, so an account
 * exists exactly when it has something to hold.
 */
export async function requireAccount(cookies: Cookies): Promise<Guarded<Account>> {
	const email = sessionEmail(cookies);
	if (!email) return { ok: false, response: unauthorized() };
	const account = await findOrCreateAccount(email);
	if (!account) return { ok: false, response: noDatabase() };
	return { ok: true, value: account };
}

/**
 * The request body, refused if it is too large or not JSON.
 *
 * The length is checked before reading: a declared `Content-Length` lets an
 * oversized body be refused without buffering it, and the read itself is
 * still guarded for a request that omits or understates it.
 */
export async function readJsonBody(request: Request): Promise<Guarded<unknown>> {
	const declared = Number(request.headers.get('content-length') ?? '0');
	if (declared > STATE_LIMITS.bytes) {
		return { ok: false, response: tooLarge() };
	}
	const raw = await request.text();
	if (raw.length > STATE_LIMITS.bytes) {
		return { ok: false, response: tooLarge() };
	}
	try {
		return { ok: true, value: JSON.parse(raw) };
	} catch {
		return { ok: false, response: json({ error: 'Ungültiges JSON.' }, { status: 400 }) };
	}
}

function tooLarge(): Response {
	const kb = Math.round(STATE_LIMITS.bytes / 1024);
	return json({ error: `Das Lager ist zu gross (über ${kb} KB).` }, { status: 413 });
}
