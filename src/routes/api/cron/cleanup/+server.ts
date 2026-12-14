import { json, text } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { config, isConfigured } from '$lib/server/env';
import { timingSafeCompare } from '$lib/server/security';
import { pruneLoginChallenges } from '$lib/server/accounts';
import { purgeDueCamps } from '$lib/server/camps';

/**
 * The daily retention job (Kapitel 8).
 *
 * Two things expire. Camps lose their personal data 90 days after the camp
 * ends — the camp row and its name survive, so a leader still sees it and
 * can reuse the menu, but the state document, which is where the allergen
 * entries live, is emptied. Spent login links are dropped a day after they
 * expire.
 *
 * Neither is left to run only when someone happens to open the app: a
 * deletion deadline that depends on traffic is not a deadline.
 */
async function runCleanup(request: Request): Promise<Response> {
	// Constant-time comparison: a plain `!==` leaks the secret byte by byte to
	// anyone who can measure the response time.
	const auth = request.headers.get('authorization') ?? '';
	if (!isConfigured.cron || !timingSafeCompare(auth, `Bearer ${config.cronSecret}`)) {
		return text('unauthorized', { status: 401 });
	}
	if (!isConfigured.database) {
		return json({ ok: true, note: 'no database configured – nothing to clean' });
	}

	// Run both even if one fails: a failed purge must not also leave spent
	// login links lying around, and the response says which part went wrong.
	const [camps, challenges] = await Promise.allSettled([purgeDueCamps(), pruneLoginChallenges()]);

	const failures = [camps, challenges]
		.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
		.map((r) => String(r.reason));

	return json(
		{
			ok: failures.length === 0,
			purgedCamps: camps.status === 'fulfilled' ? camps.value : null,
			prunedLoginLinks: challenges.status === 'fulfilled' ? challenges.value : null,
			// The messages are for the operator reading the cron log, never a user.
			failures
		},
		{ status: failures.length === 0 ? 200 : 500 }
	);
}

/**
 * Vercel invokes a scheduled job with GET; a human or another scheduler is
 * more likely to POST. Both run the same thing — the bearer token is what
 * authorises it, not the verb.
 */
export const GET: RequestHandler = ({ request }) => runCleanup(request);
export const POST: RequestHandler = ({ request }) => runCleanup(request);
