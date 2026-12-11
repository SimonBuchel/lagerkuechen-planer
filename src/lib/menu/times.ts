/**
 * Finds the time a meal is actually served, from the camp programme.
 *
 * The menu plan knows *what* is cooked; the programme knows *when* it is
 * eaten. Showing both together is what eCamp's own schedule does ("ES 18:00
 * Znacht"), and in a kitchen it is the more useful half: a cook plans
 * backwards from the serving time, not from the slot's name.
 *
 * Pure, and tolerant of a programme that names its meals differently —
 * titles are matched first, and anything unmatched falls back to the time of
 * day, so a block simply called "Essen" still lands in the right slot.
 */

import type { ParsedBlock, ParsedDay } from '../parser/types';
import type { MealSlot } from '../rules/types';

/** When a meal is served, as written in the programme. */
export interface MealTime {
	start: string | null;
	end: string | null;
}

/**
 * Title fragments that identify a slot, lower-cased and without diacritics.
 *
 * Swiss German names first, then the standard German ones, because camps
 * write either.
 */
const TITLE_HINTS: Record<MealSlot, readonly string[]> = {
	zmorge: ['zmorge', 'morgenessen', 'fruhstuck', 'brunch'],
	zmittag: ['zmittag', 'mittagessen', 'mittag', 'lunch'],
	zvieri: ['zvieri', 'zabig snack', 'nachmittagssnack'],
	znacht: ['znacht', 'abendessen', 'nachtessen', 'abend'],
	dessert: ['dessert', 'nachspeise'],
	snack: ['snack', 'zwischenverpflegung'],
	mitternachtssnack: ['mitternacht']
};

/**
 * Time windows used when the title says nothing useful. Half-open
 * `[from, to)` in minutes since midnight.
 */
const TIME_WINDOWS: Partial<Record<MealSlot, { from: number; to: number }>> = {
	zmorge: { from: 5 * 60, to: 10 * 60 + 30 },
	zmittag: { from: 11 * 60, to: 14 * 60 + 30 },
	zvieri: { from: 14 * 60 + 30, to: 17 * 60 },
	znacht: { from: 17 * 60, to: 22 * 60 }
};

/** Strips diacritics and case, so "Frühstück" matches "fruhstuck". */
function normalize(title: string): string {
	return title.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** `"18:30"` → 1110. Returns null for anything unparseable. */
export function minutesOfDay(time: string | null): number | null {
	const match = /^(\d{1,2}):(\d{2})$/.exec(time ?? '');
	if (!match) return null;
	const hours = Number(match[1]);
	const minutes = Number(match[2]);
	if (hours > 23 || minutes > 59) return null;
	return hours * 60 + minutes;
}

/** The meal blocks of a day, earliest first. */
function mealBlocks(day: ParsedDay): ParsedBlock[] {
	return day.blocks
		.filter((block) => block.category === 'ES')
		.slice()
		.sort((a, b) => (minutesOfDay(a.start) ?? 0) - (minutesOfDay(b.start) ?? 0));
}

function matchesTitle(block: ParsedBlock, slot: MealSlot): boolean {
	const title = normalize(block.title);
	return TITLE_HINTS[slot].some((hint) => title.includes(hint));
}

function matchesWindow(block: ParsedBlock, slot: MealSlot): boolean {
	const window = TIME_WINDOWS[slot];
	const start = minutesOfDay(block.start);
	if (!window || start === null) return false;
	return start >= window.from && start < window.to;
}

/**
 * When the given meal is served on the given day.
 *
 * @returns the times, or `null` when the programme has no block for it —
 *   which is normal: a camp need not schedule a Zvieri.
 */
export function mealTimeFor(day: ParsedDay | undefined, slot: MealSlot): MealTime | null {
	if (!day) return null;
	const blocks = mealBlocks(day);
	const byTitle = blocks.find((block) => matchesTitle(block, slot));
	const block = byTitle ?? blocks.find((block) => matchesWindow(block, slot));
	if (!block) return null;
	return { start: block.start, end: block.end };
}

/** `{ start: "18:30", end: "19:30" }` → `"18:30 – 19:30"`. */
export function formatMealTime(time: MealTime | null): string | null {
	if (!time?.start) return null;
	return time.end ? `${time.start} – ${time.end}` : time.start;
}
