/**
 * What a drag in the calendar means for a plan that stores meals by slot.
 *
 * eCamp's calendar moves an activity to a time, full stop. Here a meal has
 * both a kind — Zmorge, Zmittag — and a time, and only one meal of each kind
 * fits in a day. So a drop has to answer one question the geometry cannot:
 * which slot the meal occupies once it lands.
 *
 * The answer, in order: it keeps its own kind if that kind is free on the day
 * it lands; failing that it becomes the free kind whose usual hour is nearest
 * the drop; and if the day is full it swaps with whatever is there. A camp
 * that drags lunch to ten o'clock still has lunch, which is the behaviour one
 * expects and the reason not to simply read the kind off the clock.
 */

import { DEFAULT_TIMES, slotAtMinute } from './grid';
import { minutesOfDay } from './times';
import type { MealSlot } from '$lib/rules/types';

/** Every kind of meal, earliest usual hour first. */
export const SLOTS_IN_ORDER: MealSlot[] = (Object.keys(DEFAULT_TIMES) as MealSlot[]).sort(
	(a, b) =>
		(minutesOfDay(DEFAULT_TIMES[a].start) ?? 0) - (minutesOfDay(DEFAULT_TIMES[b].start) ?? 0)
);

/** How far a kind's usual hour is from a given minute. */
function distance(slot: MealSlot, minute: number): number {
	const band = DEFAULT_TIMES[slot];
	const from = minutesOfDay(band.start) ?? 0;
	const to = minutesOfDay(band.end) ?? from;
	if (minute >= from && minute <= to) return 0;
	return minute < from ? from - minute : minute - to;
}

/**
 * The slot a meal takes when it is dropped on a day at a given minute.
 *
 * @param taken the kinds the target day already has a dish for
 * @param minute where the top of the block landed
 * @param preferred the kind the dragged meal already is, or `null` when
 *   nothing is being dragged (a click on an empty hour)
 */
export function slotForDrop(
	taken: ReadonlySet<MealSlot>,
	minute: number,
	preferred: MealSlot | null
): MealSlot {
	if (preferred && !taken.has(preferred)) return preferred;

	const free = SLOTS_IN_ORDER.filter((slot) => !taken.has(slot));
	if (free.length === 0) return preferred ?? slotAtMinute(minute);

	let best = free[0];
	let bestDistance = Number.POSITIVE_INFINITY;
	for (const slot of free) {
		const d = distance(slot, minute);
		if (d < bestDistance) {
			bestDistance = d;
			best = slot;
		}
	}
	return best;
}

/** `"09:15"` for 555, clamped into the day. */
export function clockOf(minute: number): string {
	const m = Math.max(0, Math.min(24 * 60 - 1, Math.round(minute)));
	return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
