/**
 * Moving a camp between the browser and the server.
 *
 * The browser is the source of truth while someone is planning: everything
 * happens in the session store, instantly, with no round trip. Saving takes a
 * snapshot of that; loading replaces it. There is no background sync and no
 * merge, because two devices editing one camp at once is not a thing a
 * kitchen team does, and a wrong merge would be worse than no merge.
 */

import { session, setProgram } from '$lib/stores/session.svelte';
import { sanitizeCampContext } from '$lib/stores/context-schema';
import { readJson, readUnknownJson, writeJson, isStringArray } from '$lib/storage/local';
import { saveCampIdentity } from '$lib/storage/persist';
import { sanitizeCampState, type CampState } from '$lib/storage/camp-state';
import { listMembers, type CampPayload } from './camps';
import type { ParsedProgram } from '$lib/parser/types';
import type { MenuPlan } from '$lib/menu/plan';
import { sanitizeMetaMap } from '$lib/menu/meta';

/** The key the shopping list keeps its ticks under. */
const CHECKED_KEY = 'einkauf-checked';

/** And the three other things the shopping page owns, saved with the camp. */
const SOURCE_KEY = 'einkauf-herkunft';
const LISTS_KEY = 'einkauf-listen';
const ASSIGN_KEY = 'einkauf-zuordnung';

/** The key the camp context is mirrored to, so a reload keeps it. */
const CONTEXT_KEY = 'camp-context';

/** `"2026-07-11"` for today, in local time rather than UTC. */
function today(): string {
	const now = new Date();
	const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
	return local.toISOString().slice(0, 10);
}

/** Adds `days` to an ISO date. */
function addDays(date: string, days: number): string {
	return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * The camp's dates, taken from the programme where it has them.
 *
 * A programme parsed from a Picasso export often has no year — the header
 * says "Mo 11.07." and nothing more. Rather than invent one, the span falls
 * back to today plus however many days the programme has, which the user
 * then corrects in the save dialog.
 */
export function campDates(program: ParsedProgram | null): { startDate: string; endDate: string } {
	const dates = (program?.days ?? [])
		.map((day) => day.date)
		.filter((date): date is string => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date))
		.sort();
	if (dates.length > 0) return { startDate: dates[0], endDate: dates[dates.length - 1] };

	const length = Math.max(1, program?.days.length ?? 1);
	const start = today();
	return { startDate: start, endDate: addDays(start, length - 1) };
}

/** Everything that makes up the current camp, ready to send. */
export function snapshot(name: string, place: string | null): CampPayload {
	const { startDate, endDate } = campDates(session.program);
	const state: CampState = {
		program: session.program,
		context: session.context,
		plan: session.plan,
		checked: readJson<string[]>(CHECKED_KEY, isStringArray) ?? [],
		sources: readJson<string[]>(SOURCE_KEY, isStringArray) ?? [],
		// Both go out the way the page stores them and are checked on the way
		// in, like everything else here.
		lists: (readUnknownJson(LISTS_KEY) ?? []) as CampState['lists'],
		assignments: (readUnknownJson(ASSIGN_KEY) ?? []) as CampState['assignments'],
		version: 1
	};
	return { name, place, startDate, endDate, state };
}

/**
 * Replaces everything in the browser with a camp from the server.
 *
 * The context is re-checked on the way in even though the server checked it
 * on the way out: a row written by an older version of the app is as
 * unknown to this code as a hand-made request, and repairing it here is what
 * stops one bad field from blanking a page.
 *
 * It is also written into the existing object rather than over it. Pages hold
 * the context as `const ctx = session.context` and edit through that, so
 * swapping the object out from under a rendered page leaves it editing an
 * orphan: the numbers on screen keep changing and nothing is ever saved. That
 * never bit while restoring only happened on the way into a camp; it bites
 * the moment the open camp is refreshed from the server underneath a page
 * that is already up.
 */
export function restore(
	state: unknown,
	camp?: { id: string; name: string; place?: string | null }
): void {
	const source = (state ?? {}) as Partial<CampState>;

	session.campName = camp?.name ?? null;
	session.campPlace = camp?.place ?? null;
	session.campId = camp?.id ?? null;

	Object.assign(session.context, sanitizeCampContext(source.context, session.context));

	if (source.program) {
		// Goes through setProgram, so a camp saved before the planner existed
		// still arrives with a plan derived from its programme.
		setProgram(source.program as ParsedProgram);
	} else {
		session.program = null;
		session.plan = null;
	}

	// A saved plan wins over the one setProgram just derived: it is the one
	// the user actually chose.
	if (source.plan) session.plan = source.plan as MenuPlan;

	// The per-meal data is the one part of the plan that is free-form, so it
	// is the one part worth checking. Assignments to a cook the team no longer
	// has are dropped here rather than rendering as a blank avatar later.
	if (session.plan) {
		const onCamp = new Set(session.members.map((m) => m.accountId));
		session.plan.meta = sanitizeMetaMap(session.plan.meta, onCamp);
	}

	writeJson(CONTEXT_KEY, session.context);
	// Everything the shopping page keeps outside the session store. A camp
	// saved before these existed simply arrives with them empty.
	const shopping = sanitizeCampState(source);
	writeJson(CHECKED_KEY, shopping.checked);
	writeJson(SOURCE_KEY, shopping.sources);
	writeJson(LISTS_KEY, shopping.lists);
	writeJson(ASSIGN_KEY, shopping.assignments);
	saveCampIdentity(session.campId, session.campName, session.campPlace);
}

/**
 * Loads who may plan this camp, into the session.
 *
 * Called after a camp is opened and again whenever the list changes. A
 * failure leaves the list empty rather than throwing: not knowing who else is
 * on the camp must not stop somebody planning it.
 */
export async function refreshMembers(campId: string): Promise<void> {
	const result = await listMembers(campId);
	session.members = result.ok ? result.value.members : [];
	session.invitations = result.ok ? result.value.invitations : [];
}
