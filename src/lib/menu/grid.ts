/**
 * Laying out the menu plan as a calendar, the way eCamp draws a programme.
 *
 * A list of day cards answers "what is on Tuesday". A grid answers the
 * questions a kitchen actually has: are three heavy evenings in a row, is
 * there a gap between a late lunch and a late dinner, does the hiking day
 * have something portable at midday. Those are shapes, and a shape is seen,
 * not read.
 *
 * Pure geometry: given meals with times, it returns positions. No Svelte, no
 * DOM, no pixels — the caller decides how tall an hour is.
 */

import type { MealSlot } from '$lib/rules/types';
import { minutesOfDay, type MealTime } from './times';

/** When a meal is served if the programme does not say. */
export const DEFAULT_TIMES: Record<MealSlot, { start: string; end: string }> = {
	zmorge: { start: '07:30', end: '08:15' },
	zmittag: { start: '12:00', end: '13:00' },
	zvieri: { start: '15:30', end: '16:00' },
	znacht: { start: '18:30', end: '19:30' },
	dessert: { start: '19:30', end: '20:00' },
	snack: { start: '21:00', end: '21:30' },
	mitternachtssnack: { start: '23:30', end: '23:59' }
};

/**
 * The shortest block that is still readable, in minutes.
 *
 * A quarter-hour dessert drawn to scale is a line, not a block. eCamp has the
 * same floor for a short activity: the calendar is read for the shape of the
 * day, and a shape needs something to be a shape of.
 */
const MIN_DURATION = 45;

/** One meal, placed. */
export interface PlacedMeal {
	slot: MealSlot;
	/** Minutes from the top of the grid. */
	offset: number;
	/** How many minutes tall. */
	duration: number;
	/** `"12:00 – 13:00"`, for the block's label. */
	label: string;
}

/** The grid's vertical extent and its hour marks. */
export interface GridAxis {
	/** First minute shown, always on the hour. */
	fromMinute: number;
	/** Last minute shown, always on the hour. */
	toMinute: number;
	/** The hours to label, e.g. `[6, 7, …, 23]`. */
	hours: number[];
}

/** `"07:30"` for 450. */
export function formatMinute(minute: number): string {
	const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(minute)));
	const hour = Math.floor(clamped / 60);
	const rest = clamped % 60;
	return `${String(hour).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

/**
 * The times a meal is served: the programme's, falling back to the usual
 * ones for that slot.
 */
export function resolveTime(slot: MealSlot, time: MealTime | null): { from: number; to: number } {
	const fallback = DEFAULT_TIMES[slot];
	const from = minutesOfDay(time?.start ?? null) ?? minutesOfDay(fallback.start) ?? 0;
	const rawTo = minutesOfDay(time?.end ?? null) ?? minutesOfDay(fallback.end) ?? from + 60;
	// An end before the start means a meal running past midnight, or a bad
	// programme. Either way it is drawn as a short block, not a negative one.
	const to = rawTo > from ? rawTo : from + MIN_DURATION;
	return { from, to: Math.max(to, from + MIN_DURATION) };
}

/**
 * The axis that fits every given meal, rounded out to whole hours.
 *
 * An empty plan still gets a sensible window rather than a zero-height grid:
 * breakfast to late evening, which is what a camp day looks like.
 */
export function axisFor(times: { from: number; to: number }[]): GridAxis {
	const DEFAULT_FROM = 6 * 60;
	const DEFAULT_TO = 22 * 60;

	const earliest = times.length ? Math.min(...times.map((t) => t.from)) : DEFAULT_FROM;
	const latest = times.length ? Math.max(...times.map((t) => t.to)) : DEFAULT_TO;

	const fromHour = Math.floor(Math.min(earliest, DEFAULT_FROM) / 60);
	const toHour = Math.ceil(Math.max(latest, DEFAULT_TO) / 60);

	const hours: number[] = [];
	for (let hour = fromHour; hour <= toHour; hour += 1) hours.push(hour);
	return { fromMinute: fromHour * 60, toMinute: toHour * 60, hours };
}

/** Places one day's meals against the axis. */
export function placeDay(
	meals: { slot: MealSlot; time: MealTime | null }[],
	axis: GridAxis
): PlacedMeal[] {
	return meals
		.map((meal) => {
			const { from, to } = resolveTime(meal.slot, meal.time);
			return {
				slot: meal.slot,
				offset: from - axis.fromMinute,
				duration: to - from,
				label: `${formatMinute(from)} – ${formatMinute(to)}`
			};
		})
		.sort((a, b) => a.offset - b.offset);
}

/** Every slot the calendar can drop a meal into, earliest first. */
const SLOTS_BY_TIME: MealSlot[] = (Object.keys(DEFAULT_TIMES) as MealSlot[]).sort(
	(a, b) =>
		(minutesOfDay(DEFAULT_TIMES[a].start) ?? 0) - (minutesOfDay(DEFAULT_TIMES[b].start) ?? 0)
);

/**
 * Which meal a given time of day belongs to.
 *
 * The calendar's vertical axis is the clock, so dropping a block at 12:30
 * has to mean something in a model that stores meals by slot rather than by
 * minute: it means midday. Inside a slot's usual band the answer is that
 * slot; between two bands it is whichever band is nearer, so there is no
 * dead zone where a drop would be refused.
 */
export function slotAtMinute(minute: number): MealSlot {
	let best = SLOTS_BY_TIME[0];
	let bestDistance = Number.POSITIVE_INFINITY;
	for (const slot of SLOTS_BY_TIME) {
		const band = DEFAULT_TIMES[slot];
		const from = minutesOfDay(band.start) ?? 0;
		const to = minutesOfDay(band.end) ?? from;
		if (minute >= from && minute <= to) return slot;
		const distance = minute < from ? from - minute : minute - to;
		if (distance < bestDistance) {
			bestDistance = distance;
			best = slot;
		}
	}
	return best;
}
