/**
 * Keeping a camp across a reload.
 *
 * The camp context has always survived, because it is a handful of numbers.
 * The programme and the menu plan did not: they lived only in memory, so a
 * refresh, a crash, or following a link from outside the app emptied every
 * page. That is the kind of loss nobody reports as a bug — they just assume
 * they did something wrong and import the PDF again.
 *
 * This is the browser's copy, not a backup. Signed-in users get a real one
 * on the server; this is what makes the app usable before and without that.
 */

import { readUnknownJson, writeJson, removeKey } from './local';
import type { ParsedProgram } from '$lib/parser/types';
import type { MenuPlan } from '$lib/menu/plan';

export const PROGRAM_KEY = 'camp-program';
export const PLAN_KEY = 'camp-plan';

/**
 * Roughly how much a stored camp may take.
 *
 * `localStorage` is a few megabytes for the whole origin, shared with the
 * context and the shopping ticks. A programme far past this is not a camp
 * someone is planning; it is a file that should not have parsed.
 */
const MAX_CHARS = 2_000_000;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * A stored programme, if it still looks like one.
 *
 * The check is deliberately shallow: `days` being an array of objects is
 * what every page actually depends on, and anything deeper would be a second
 * copy of the parser's schema, drifting away from the first. A programme
 * that passes this and is still wrong shows up as an odd day, not a blank
 * app — and the user can re-import.
 */
export function readProgram(): ParsedProgram | null {
	const raw = readUnknownJson(PROGRAM_KEY);
	if (!isRecord(raw)) return null;
	if (!Array.isArray(raw.days) || raw.days.length === 0) return null;
	if (!raw.days.every(isRecord)) return null;
	return raw as unknown as ParsedProgram;
}

/** A stored plan, if it still looks like one. */
export function readPlan(): MenuPlan | null {
	const raw = readUnknownJson(PLAN_KEY);
	if (!isRecord(raw)) return null;
	if (!Array.isArray(raw.days)) return null;
	if (!raw.days.every(isRecord)) return null;
	return raw as unknown as MenuPlan;
}

/**
 * Writes a value, or clears the key when there is nothing to write.
 *
 * Oversized data is dropped rather than stored: a half-written camp that
 * fails the quota would be read back as a camp, and a missing one at least
 * reads back as missing.
 */
function persist(key: string, value: unknown): void {
	if (value === null || value === undefined) {
		removeKey(key);
		return;
	}
	let serialized: string;
	try {
		serialized = JSON.stringify(value);
	} catch {
		// A cycle, or a value JSON cannot represent.
		removeKey(key);
		return;
	}
	if (serialized.length > MAX_CHARS) {
		removeKey(key);
		return;
	}
	writeJson(key, value);
}

export function saveProgram(program: ParsedProgram | null): void {
	persist(PROGRAM_KEY, program);
}

export function savePlan(plan: MenuPlan | null): void {
	persist(PLAN_KEY, plan);
}

/** Forgets the stored camp. Used when starting a new one. */
export function clearStoredCamp(): void {
	removeKey(PROGRAM_KEY);
	removeKey(PLAN_KEY);
	removeKey(IDENTITY_KEY);
}

/** Which camp is open, so a reload lands back in it rather than nowhere. */
const IDENTITY_KEY = 'camp-identity';

export interface CampIdentity {
	id: string | null;
	name: string | null;
	place: string | null;
}

/** Capped, because the name goes straight into the navigation bar. */
function label(value: unknown): string | null {
	return typeof value === 'string' ? value.slice(0, 120) : null;
}

/** The open camp's id, name and place, or nulls. */
export function readCampIdentity(): CampIdentity {
	const raw = readUnknownJson(IDENTITY_KEY);
	if (!isRecord(raw)) return { id: null, name: null, place: null };
	return {
		id: typeof raw.id === 'string' ? raw.id : null,
		name: label(raw.name),
		place: label(raw.place)
	};
}

export function saveCampIdentity(
	id: string | null,
	name: string | null,
	place: string | null = null
): void {
	if (!id && !name) {
		removeKey(IDENTITY_KEY);
		return;
	}
	writeJson(IDENTITY_KEY, { id, name, place });
}
