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
	/** Which of the side-by-side columns it sits in, 0-based. */
	lane: number;
	/** How many columns its cluster of overlapping meals needs. */
	lanes: number;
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

/** A meal's own serving time, as the kitchen set it in the calendar. */
export interface ServedTime {
	from: string | null;
	to: string | null;
}

/**
 * The times a meal is served.
 *
 * Three sources, most specific first: the time the kitchen dragged it to,
 * then the programme's, then the usual time for that kind of meal. The
 * first exists so the calendar can put a meal anywhere -- the slot still
 * says what kind of meal it is, and the clock no longer has to agree with
 * it.
 */
export function resolveTime(
	slot: MealSlot,
	time: MealTime | null,
	served: ServedTime | null = null
): { from: number; to: number } {
	const fallback = DEFAULT_TIMES[slot];
	const own = minutesOfDay(served?.from ?? null);
	const from = own ?? minutesOfDay(time?.start ?? null) ?? minutesOfDay(fallback.start) ?? 0;
	const rawTo =
		(own === null ? null : minutesOfDay(served?.to ?? null)) ??
		(own === null ? minutesOfDay(time?.end ?? null) : null) ??
		(own === null ? minutesOfDay(fallback.end) : own + defaultLength(slot)) ??
		from + 60;
	// An end before the start means a meal running past midnight, or a bad
	// programme. Either way it is drawn as a short block, not a negative one.
	const to = rawTo > from ? rawTo : from + MIN_DURATION;
	return { from, to: Math.max(to, from + MIN_DURATION) };
}

/** How long that kind of meal usually lasts, in minutes. */
export function defaultLength(slot: MealSlot): number {
	const band = DEFAULT_TIMES[slot];
	const from = minutesOfDay(band.start) ?? 0;
	const to = minutesOfDay(band.end) ?? from + MIN_DURATION;
	return Math.max(MIN_DURATION, to - from);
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
	meals: { slot: MealSlot; time: MealTime | null; served?: ServedTime | null }[],
	axis: GridAxis
): PlacedMeal[] {
	const placed = meals
		.map((meal) => {
			const { from, to } = resolveTime(meal.slot, meal.time, meal.served ?? null);
			return {
				slot: meal.slot,
				offset: from - axis.fromMinute,
				duration: to - from,
				label: `${formatMinute(from)} – ${formatMinute(to)}`,
				lane: 0,
				lanes: 1
			};
		})
		.sort((a, b) => a.offset - b.offset || a.duration - b.duration);
	assignLanes(placed);
	return placed;
}

/**
 * Side by side, where two meals share an hour.
 *
 * Once a meal can be dragged to any time, two of them can overlap -- a late
 * Zmittag running into a Zvieri. Drawing one on top of the other hides a
 * meal, which on this page is the one thing that must not happen, so they
 * share the width instead. eCamp splits an overlapping activity the same
 * way.
 *
 * Meals are split per *cluster* of mutual overlap rather than per day, so
 * one overlap at noon does not make every block of the day half as wide.
 */
function assignLanes(placed: PlacedMeal[]): void {
	let cluster: PlacedMeal[] = [];
	let clusterEnd = -Infinity;

	const close = () => {
		const lanes = cluster.reduce((max, m) => Math.max(max, m.lane + 1), 1);
		for (const meal of cluster) meal.lanes = lanes;
		cluster = [];
		clusterEnd = -Infinity;
	};

	for (const meal of placed) {
		if (meal.offset >= clusterEnd) close();
		// The first lane this meal does not collide with in its cluster.
		const taken = new Set(
			cluster.filter((m) => m.offset + m.duration > meal.offset).map((m) => m.lane)
		);
		let lane = 0;
		while (taken.has(lane)) lane += 1;
		meal.lane = lane;
		cluster.push(meal);
		clusterEnd = Math.max(clusterEnd, meal.offset + meal.duration);
	}
	close();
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
