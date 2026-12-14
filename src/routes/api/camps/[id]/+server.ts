/**
 * `GET|PUT|DELETE /api/camps/<id>` — one saved camp.
 *
 * There is no partial update. The name and the place are edited inside the
 * camp, by the same autosave that writes everything else, so the one write
 * path carries them along with the rest.
 *
 * A camp that belongs to somebody else is reported as missing, not as
 * forbidden: "this id exists but is not yours" is itself information.
 */

import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { deleteCamp, loadCamp, updateCamp } from '$lib/server/camps';
import { readCampMeta, sanitizeCampState } from '$lib/storage/camp-state';
import { clientKey, RateLimiter } from '$lib/server/ratelimit';
import { noDatabase, readJsonBody, requireAccount } from '../_guard';

function notFound(): Response {
	return json({ error: 'Lager nicht gefunden.' }, { status: 404 });
}

// A save is a write; 30 a minute is far above real use and well below abuse.
const limiter = new RateLimiter({ limit: 30, windowMs: 60_000 });

export const GET: RequestHandler = async ({ cookies, params }) => {
	const account = await requireAccount(cookies);
	if (!account.ok) return account.response;

	const result = await loadCamp(account.value.id, params.id);
	if (result.ok) return json({ camp: result.value });
	return result.error === 'no-database' ? noDatabase() : notFound();
};

export const PUT: RequestHandler = async ({ cookies, params, request, getClientAddress }) => {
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
	const result = await updateCamp(account.value.id, params.id, { ...meta.value, state });
	if (result.ok) return json({ camp: result.value });
	return result.error === 'no-database' ? noDatabase() : notFound();
};

export const DELETE: RequestHandler = async ({ cookies, params }) => {
	const account = await requireAccount(cookies);
	if (!account.ok) return account.response;

	const result = await deleteCamp(account.value.id, params.id);
	if (result.ok) return json({ deleted: true });
	return result.error === 'no-database' ? noDatabase() : notFound();
};
