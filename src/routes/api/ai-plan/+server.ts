/**
 * Optional AI menu planner (Phase 6). Turns the camp context into a compact
 * prompt, asks Claude for a slot-by-slot assignment with a constrained JSON
 * schema, and returns a validated assignment the client folds into its plan.
 *
 * Requires ANTHROPIC_API_KEY (server-side only). When it is unset the route
 * returns 503 and the UI keeps the free, deterministic planner. The key is read
 * from the environment and never exposed to the client.
 */

import { json, type RequestHandler } from '@sveltejs/kit';
import Anthropic from '@anthropic-ai/sdk';
import { config as serverEnv, isConfigured } from '$lib/server/env';
import { aiPlanSchema, buildAiMessages, validateAssignment, type AiPlanInput } from '$lib/menu/ai';
import { clientKey, RateLimiter } from '$lib/server/ratelimit';

/**
 * Every call here costs money, so the budget is deliberately tight: a handful
 * of plan generations per minute is far more than a person needs, and it caps
 * what a runaway script or a stolen endpoint can spend.
 */
const limiter = new RateLimiter({ limit: 5, windowMs: 60_000 });

/** Guards against a payload that would blow up the prompt (and the bill). */
const MAX_DAYS = 60;
const MAX_CATALOG = 500;
const MAX_BODY_BYTES = 512 * 1024;

// Give the serverless function room for one thinking model call (Vercel Hobby: max 60s).
export const config = { maxDuration: 60 };

export const POST: RequestHandler = async ({ request, getClientAddress }) => {
	if (!isConfigured.ai) {
		return json(
			{ error: 'KI-Planer ist nicht konfiguriert (ANTHROPIC_API_KEY fehlt).' },
			{ status: 503 }
		);
	}

	const quota = limiter.check(clientKey(request, getClientAddress));
	if (!quota.allowed) {
		return json(
			{ error: 'Zu viele KI-Anfragen in kurzer Zeit. Bitte kurz warten.' },
			{ status: 429, headers: { 'retry-after': String(quota.retryAfterSeconds) } }
		);
	}

	const declaredLength = Number(request.headers.get('content-length') ?? 0);
	if (declaredLength > MAX_BODY_BYTES) {
		return json({ error: 'Anfrage zu gross.' }, { status: 413 });
	}

	let input: AiPlanInput;
	try {
		input = (await request.json()) as AiPlanInput;
	} catch {
		return json({ error: 'Ungültige Anfrage.' }, { status: 400 });
	}
	if (!Array.isArray(input?.days) || !Array.isArray(input?.catalog)) {
		return json({ error: 'Ungültige Anfrage.' }, { status: 400 });
	}
	if (input.days.length === 0 || input.catalog.length === 0) {
		return json({ error: 'Kein Programm oder keine Rezepte vorhanden.' }, { status: 400 });
	}
	if (input.days.length > MAX_DAYS || input.catalog.length > MAX_CATALOG) {
		return json({ error: 'Programm oder Rezeptliste zu gross.' }, { status: 413 });
	}

	const client = new Anthropic({ apiKey: serverEnv.anthropicApiKey });
	const { system, user } = buildAiMessages(input);

	try {
		const response = await client.messages.create({
			model: 'claude-opus-5',
			max_tokens: 8000,
			thinking: { type: 'adaptive' },
			output_config: {
				effort: 'low',
				format: { type: 'json_schema', schema: aiPlanSchema(input) }
			},
			system,
			messages: [{ role: 'user', content: user }]
		});

		if (response.stop_reason === 'refusal') {
			return json(
				{ error: 'Die KI hat die Anfrage abgelehnt. Bitte den Regel-Planer nutzen.' },
				{ status: 502 }
			);
		}

		const text = response.content.find((b) => b.type === 'text');
		if (!text || text.type !== 'text') {
			return json({ error: 'Leere Antwort der KI.' }, { status: 502 });
		}

		const assignment = validateAssignment(input, JSON.parse(text.text));
		return json({ assignment });
	} catch (err) {
		console.error('ai-plan failed', err);
		return json(
			{ error: 'KI-Planung fehlgeschlagen. Bitte erneut versuchen oder den Regel-Planer nutzen.' },
			{ status: 502 }
		);
	}
};
