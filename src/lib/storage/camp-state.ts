/**
 * The shape of a saved camp, and how it is checked on the way in and out.
 *
 * What the browser sends is never trusted. A camp is saved by the person who
 * owns it, so the realistic risk is not an attacker but a stale or corrupted
 * document — an older version of the app, a half-finished edit, a hand-made
 * API call. Either way the server decides what a camp may contain, and the
 * same check runs when loading, because a row written by an older version is
 * as untrusted as a request.
 *
 * Repairing beats rejecting: a camp someone spent an evening on should come
 * back with one odd field dropped, not refuse to load.
 */

import { defaultCampContext, sanitizeCampContext } from '$lib/stores/context-schema';
// Type-only, so the store module (which holds a rune) is never pulled onto the server.
import type { CampContext } from '$lib/stores/session.svelte';

/** Hard caps, so one camp cannot fill the database or a response body. */
export const STATE_LIMITS = {
	/** Serialized state, in bytes. A 14-day camp is far below this. */
	bytes: 512 * 1024,
	nameLength: 120,
	placeLength: 120,
	days: 120
} as const;

/** Everything a saved camp holds. */
export interface CampState {
	/** The imported programme, as the parser produced it. */
	program: unknown;
	/** Groups, diets, equipment and budget. */
	context: CampContext;
	/** The menu plan: a recipe id per slot per day. */
	plan: unknown;
	/** Which shopping-list lines are ticked off. */
	checked: string[];
	/** Ingredient names the Pfadi already owns, so they are fetched not bought. */
	sources: string[];
	/** The camp's hand-made shopping lists, as `{ id, name }`. */
	lists: { id: string; name: string }[];
	/** Which list each ingredient is on, as `[name, listId]` pairs. */
	assignments: [string, string][];
	/** Schema version, so a future change can migrate rather than guess. */
	version: number;
}

export const CAMP_STATE_VERSION = 1;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Trims and caps a string; anything else becomes the fallback. */
function text(value: unknown, max: number, fallback = ''): string {
	return typeof value === 'string' ? value.trim().slice(0, max) : fallback;
}

/** Keeps only the string entries, capped in count and length. */
function stringList(value: unknown, max: number): string[] {
	if (!Array.isArray(value)) return [];
	return value.filter((x): x is string => typeof x === 'string').slice(0, max);
}

/** Keeps only `{ id, name }` entries, both non-empty, capped in count. */
function namedList(value: unknown, max: number): { id: string; name: string }[] {
	if (!Array.isArray(value)) return [];
	const out: { id: string; name: string }[] = [];
	for (const entry of value) {
		if (!isRecord(entry)) continue;
		const id = text(entry.id, 64);
		const name = text(entry.name, 60);
		if (!id || !name) continue;
		out.push({ id, name });
		if (out.length >= max) break;
	}
	return out;
}

/** Keeps only `[string, string]` pairs, both non-empty, capped in count. */
function pairList(value: unknown, max: number): [string, string][] {
	if (!Array.isArray(value)) return [];
	const out: [string, string][] = [];
	for (const entry of value) {
		if (!Array.isArray(entry) || entry.length !== 2) continue;
		const [a, b] = entry;
		if (typeof a !== 'string' || typeof b !== 'string') continue;
		const left = a.trim().slice(0, 120);
		const right = b.trim().slice(0, 80);
		if (!left || !right) continue;
		out.push([left, right]);
		if (out.length >= max) break;
	}
	return out;
}

/**
 * Repairs any value into a `CampState`.
 *
 * `program` and `plan` pass through as opaque JSON: they are the parser's and
 * the planner's own shapes, which already validate on load in the browser,
 * and duplicating those two schemas here would mean two definitions drifting
 * apart. Their *size* is capped by the caller.
 */
export function sanitizeCampState(raw: unknown): CampState {
	const source = isRecord(raw) ? raw : {};
	return {
		program: source.program ?? null,
		context: sanitizeCampContext(source.context, defaultCampContext()),
		plan: source.plan ?? null,
		checked: stringList(source.checked, 5000),
		sources: stringList(source.sources, 2000),
		lists: namedList(source.lists, 40),
		assignments: pairList(source.assignments, 2000),
		version: CAMP_STATE_VERSION
	};
}

/** The metadata stored in the camp's own columns. */
export interface CampMeta {
	name: string;
	place: string | null;
	startDate: string;
	endDate: string;
}

/** `"2026-07-01"` and nothing else. */
export function isIsoDate(value: unknown): value is string {
	if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const parsed = new Date(`${value}T00:00:00Z`);
	return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export type MetaResult = { ok: true; value: CampMeta } | { ok: false; error: string };

/**
 * Checks the metadata, which — unlike the state — is rejected rather than
 * repaired: a camp with a guessed date would quietly plan the wrong days.
 */
export function readCampMeta(raw: unknown): MetaResult {
	const source = isRecord(raw) ? raw : {};
	const name = text(source.name, STATE_LIMITS.nameLength);
	if (!name) return { ok: false, error: 'Das Lager braucht einen Namen.' };

	const startDate = source.startDate;
	const endDate = source.endDate;
	if (!isIsoDate(startDate) || !isIsoDate(endDate)) {
		return { ok: false, error: 'Start- und Enddatum müssen im Format JJJJ-MM-TT vorliegen.' };
	}
	if (endDate < startDate) {
		return { ok: false, error: 'Das Lager kann nicht enden, bevor es beginnt.' };
	}
	const days = Math.round(
		(Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86_400_000
	);
	if (days > STATE_LIMITS.days) {
		return { ok: false, error: `Ein Lager dauert höchstens ${STATE_LIMITS.days} Tage.` };
	}

	const place = text(source.place, STATE_LIMITS.placeLength);
	return { ok: true, value: { name, place: place || null, startDate, endDate } };
}
