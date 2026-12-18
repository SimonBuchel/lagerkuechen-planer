/**
 * Splitting the shopping between people, the way eCamp splits material.
 *
 * eCamp's Materialliste is one list per person or per free-text name, and an
 * item belongs to exactly one of them. A kitchen wants the same thing for
 * food: Anna does the Migros run, Toni fetches the drinks, and the rest is
 * just «the shopping list».
 *
 * Three decisions, all of them about not making work:
 *
 *  - **Unassigned is the default and the normal case.** A camp that never
 *    opens this still sees one plain list, exactly as before. Assigning is
 *    something you do to the handful of items somebody else is fetching,
 *    not a field you fill in forty times.
 *
 *  - **A list is a name, not an account.** A member's list is addressed by
 *    their account id so it follows a rename; a hand-made list is addressed
 *    by an id of its own, so two lists may be called «Getränke» without one
 *    swallowing the other.
 *
 *  - **Keyed by ingredient name**, like the stockroom marks next door: Anna
 *    fetches the apples, not «the apples on Tuesday's run».
 */

import { normalizeName } from './sources';

/** A list made by hand, as opposed to one belonging to a camp member. */
export interface CustomList {
	id: string;
	name: string;
}

/**
 * Which list an item is on.
 *
 * `member:<accountId>` for a person, `custom:<id>` for a hand-made list.
 * The prefix keeps the two apart without a second field, and makes an
 * orphaned id — a member who left, a list that was deleted — recognisable
 * rather than silently matching the wrong thing.
 */
export type ListId = string;

export function memberListId(accountId: string): ListId {
	return `member:${accountId}`;
}

export function customListId(id: string): ListId {
	return `custom:${id}`;
}

/** Name → list. Items with no entry are on the plain shopping list. */
export type Assignments = ReadonlyMap<string, ListId>;

/** A list as the page shows it, whoever it belongs to. */
export interface ListOption {
	id: ListId;
	label: string;
}

/** One heading and the items under it. */
export interface ListGroup<T> {
	/** `null` for the plain shopping list — everything nobody claimed. */
	id: ListId | null;
	label: string;
	items: T[];
}

export const UNASSIGNED_LABEL = 'Einkaufsliste';

export function listOf(assignments: Assignments, name: string): ListId | null {
	return assignments.get(normalizeName(name)) ?? null;
}

/** Puts an item on a list, or back on the plain one with `null`. */
export function assign(
	assignments: Assignments,
	name: string,
	list: ListId | null
): Map<string, ListId> {
	const next = new Map(assignments);
	const key = normalizeName(name);
	if (!key) return next;
	if (list === null) next.delete(key);
	else next.set(key, list);
	return next;
}

/** Drops every item that pointed at a list that no longer exists. */
export function pruneAssignments(
	assignments: Assignments,
	known: readonly ListId[]
): {
	assignments: Map<string, ListId>;
	removed: number;
} {
	const live = new Set(known);
	const next = new Map<string, ListId>();
	let removed = 0;
	for (const [name, list] of assignments) {
		if (live.has(list)) next.set(name, list);
		else removed += 1;
	}
	return { assignments: next, removed };
}

/**
 * Groups items by the list they are on.
 *
 * The plain list comes last and is always present, even when empty: it is
 * the list the page is about, and a shopping page whose main list vanishes
 * because everything was handed out reads as a bug.
 *
 * Only lists that actually hold something get a heading — an empty list for
 * every member of a twelve-person team is twelve headings of nothing.
 */
export function groupByList<T extends { name: string }>(
	items: readonly T[],
	assignments: Assignments,
	options: readonly ListOption[]
): ListGroup<T>[] {
	const byId = new Map<ListId, T[]>();
	const plain: T[] = [];

	for (const item of items) {
		const id = listOf(assignments, item.name);
		if (id === null) {
			plain.push(item);
			continue;
		}
		const bucket = byId.get(id);
		if (bucket) bucket.push(item);
		else byId.set(id, [item]);
	}

	const groups: ListGroup<T>[] = [];
	for (const option of options) {
		const held = byId.get(option.id);
		if (held && held.length > 0) groups.push({ id: option.id, label: option.label, items: held });
	}
	groups.push({ id: null, label: UNASSIGNED_LABEL, items: plain });
	return groups;
}

/** True once anything at all has been handed out. */
export function anyAssigned(assignments: Assignments): boolean {
	return assignments.size > 0;
}

/** Reads stored hand-made lists, ignoring anything that is not one. */
export function sanitizeLists(raw: unknown): CustomList[] {
	if (!Array.isArray(raw)) return [];
	const seen = new Set<string>();
	const out: CustomList[] = [];
	for (const entry of raw) {
		if (typeof entry !== 'object' || entry === null) continue;
		const { id, name } = entry as { id?: unknown; name?: unknown };
		if (typeof id !== 'string' || typeof name !== 'string') continue;
		const trimmed = name.trim().slice(0, 60);
		if (!id.trim() || !trimmed || seen.has(id)) continue;
		seen.add(id);
		out.push({ id, name: trimmed });
		if (out.length >= 40) break;
	}
	return out;
}

/** Reads a stored assignment map, as the `[name, list]` pairs it is saved as. */
export function sanitizeAssignments(raw: unknown): Map<string, ListId> {
	const out = new Map<string, ListId>();
	if (!Array.isArray(raw)) return out;
	for (const entry of raw) {
		if (!Array.isArray(entry) || entry.length !== 2) continue;
		const [name, list] = entry;
		if (typeof name !== 'string' || typeof list !== 'string') continue;
		const key = normalizeName(name);
		if (!key || !list.trim()) continue;
		out.set(key, list);
		if (out.size >= 2000) break;
	}
	return out;
}
