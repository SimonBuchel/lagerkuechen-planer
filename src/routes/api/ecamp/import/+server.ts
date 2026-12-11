/**
 * POST /api/ecamp/import  { periodIri }
 *
 * Reads one period's schedule from eCamp and returns it as a ParsedProgram —
 * the same shape the PDF parsers produce, but with exact times.
 */

import { json, type RequestHandler } from '@sveltejs/kit';
import { fetchPeriodData } from '$lib/ecamp/client';
import { mapPeriodToProgram } from '$lib/ecamp/map';
import { validateProgram } from '$lib/parser/validate';
import { config } from '$lib/server/env';
import { ecampDisabled, errorResponse, requireAuth } from '../_session';

/**
 * The period comes from the client, so it is a parameter in a URL we then
 * fetch. Matching it against the exact shape eCamp uses keeps it from
 * becoming a way to point our server at some other path or host.
 */
const PERIOD_IRI = /^\/api\/periods\/[\w-]+$/;

export const POST: RequestHandler = async ({ request, cookies, fetch, locals }) => {
	const disabled = ecampDisabled();
	if (disabled) return disabled;

	let periodIri = '';
	try {
		const body = (await request.json()) as { periodIri?: unknown };
		periodIri = typeof body.periodIri === 'string' ? body.periodIri : '';
	} catch {
		/* an unparseable body simply leaves periodIri empty */
	}
	if (!PERIOD_IRI.test(periodIri)) {
		return json({ error: 'Ungültige Periode.' }, { status: 400 });
	}

	try {
		const auth = await requireAuth(cookies, fetch);
		const data = await fetchPeriodData(config.ecampApiBase, auth, periodIri);
		const program = mapPeriodToProgram(data);
		validateProgram(program);
		return json({ program });
	} catch (err) {
		return errorResponse(err, cookies, locals.locale);
	}
};
