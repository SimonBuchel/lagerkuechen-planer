/**
 * `GET /api/camps` — the account's camps.
 * `POST /api/camps` — save a new one.
 */

import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { createCamp, listCamps } from '$lib/server/camps';
import { readCampMeta, sanitizeCampState } from '$lib/storage/camp-state';
import { clientKey, RateLimiter } from '$lib/server/ratelimit';
import { noDatabase, readJsonBody, requireAccount } from './_guard';

// A save is a write; 30 a minute is far above real use and well below abuse.
const limiter = new RateLimiter({ limit: 30, windowMs: 60_000 });

export const GET: RequestHandler = async ({ cookies }) => {
	const account = await requireAccount(cookies);
	if (!account.ok) return account.response;

	const result = await listCamps(account.value.id);
	if (!result.ok) return noDatabase();
	return json({ camps: result.value });
};

export const POST: RequestHandler = async ({ cookies, request, getClientAddress }) => {
	if (!limiter.check(clientKey(request, getClientAddress)).allowed) {
		return json({ error: 'Zu viele Anfragen. Bitte kurz warten.' }, { status: 429 });
	}

	const account = await requireAccount(cookies);
	if (!account.ok) return account.response;

	const body = await readJsonBody(request);
	if (!body.ok) return body.response;

	const meta = readCampMeta(body.value);
	if (!meta.ok) return json({ error: meta.error }, { status: 400 });

	const state = sanitizeCampState((body.value as { state?: unknown } | null)?.state ?? body.value);
	const created = await createCamp(account.value.id, { ...meta.value, state });
	if (!created.ok) return noDatabase();
	return json({ camp: created.value }, { status: 201 });
};
