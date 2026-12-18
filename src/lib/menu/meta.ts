/**
 * Per-meal planning data (Phase 6).
 *
 * The menu plan itself only ever said *which dish* goes in which slot. A camp
 * kitchen needs more than that: who cooks it, whether the shopping is done,
 * how many actually eat, and the notes nobody writes into a cookbook — "Teig
 * am Vorabend ansetzen". eCamp keeps the same kind of data on an activity, and
 * this is the equivalent for a meal.
 *
 * It lives beside the slots rather than inside them, keyed by day and slot, so
 * the existing `MenuDay.slots` shape — which the planner, the shopping list and
 * every fixture test read — stays exactly as it was. Everything here is
 * optional: a plan with no metadata at all is a valid plan, and
 * {@link readMeta} answers for it.
 */

import { sanitizeBlocks, type BlockId } from './blocks';
import { validateCustomRecipe } from '../recipes/library';
import { recipeById } from '../recipes/registry';
import type { Recipe } from '../recipes/types';
import type { MealSlot } from '../rules/types';

/** Where a meal stands in the kitchen's own workflow. */
export type MealStatus = 'nicht-geplant' | 'offen' | 'eingekauft';

/**
 * The colour a meal carries in the overview.
 *
 * It is a *label*, not a derivation: the planner can tell a vegan recipe from
 * a meat one, but only the kitchen knows that today's Znacht is being cooked
 * vegetarian for everyone because the meat delivery fell through.
 */
export type MealTag = 'normal' | 'vegi' | 'vegan';

export interface MealMeta {
	/** `null` means "take it from the recipe", which is what most meals do. */
	tag: MealTag | null;
	status: MealStatus;
	/** Ids of the kitchen-team members responsible, in no particular order. */
	cooks: string[];
	/** The kitchen's own preparation notes, on top of the recipe's steps. */
	notes: string;
	/** Head count for this one meal, or `null` for the whole camp. */
	persons: number | null;
	/**
	 * How the meal's page is arranged, or `null` for the default order.
	 * See `blocks.ts` — a meal nobody rearranged stores nothing.
	 */
	blocks: BlockId[] | null;
	/** When the cooking starts, `HH:MM`, or `null` to go by the programme. */
	startsAt: string | null;
	/**
	 * When the meal is served, `HH:MM`, or `null` to go by the programme.
	 *
	 * The slot says *which* meal it is -- Zmittag is Zmittag whether it is at
	 * noon or at two. The clock says *when*, and a camp moves a meal for the
	 * day it actually has: lunch at ten before a long hike, Znacht at nine
	 * after one. Both are stored, because the kitchen needs the first and the
	 * calendar needs the second.
	 */
	servedFrom: string | null;
	/** When it is over, `HH:MM`. Ignored unless `servedFrom` is set. */
	servedTo: string | null;
	/**
	 * This camp's own version of the recipe, or `null` to use the library's.
	 *
	 * A kitchen adjusts a recipe to its camp — more garlic, no nuts because
	 * of TN-07, half the chilli because the Wölfe are coming. That belongs
	 * to this meal, not to the library, so it is stored here and the library
	 * is only touched when somebody explicitly says so.
	 */
	recipe: Recipe | null;
}

export const STATUS_LABELS: Record<MealStatus, string> = {
	'nicht-geplant': 'Nicht geplant',
	offen: 'Offen',
	eingekauft: 'Eingekauft'
};

/** Chip styling per status, so the list and the detail page agree. */
export const STATUS_STYLES: Record<MealStatus, string> = {
	'nicht-geplant': 'bg-gray-100 text-gray-500',
	offen: 'bg-amber-100 text-amber-800',
	eingekauft: 'bg-green-100 text-green-800'
};

export const TAG_LABELS: Record<MealTag, string> = {
	normal: 'Normal',
	vegi: 'Vegetarisch',
	vegan: 'Vegan'
};

/**
 * The colours the user picks from: grey, yellow, green.
 *
 * `bar` is the strip down the left of a row — the same device eCamp uses to
 * make a long list scannable without reading a word of it.
 */
export const TAG_STYLES: Record<
	MealTag,
	{ bar: string; chip: string; swatch: string; block: string }
> = {
	normal: {
		bar: 'bg-gray-300',
		chip: 'bg-gray-100 text-gray-600',
		swatch: 'bg-gray-300',
		// Solid fills, as eCamp draws a Grobprogramm block: the colour carries
		// the whole block edge to edge, with dark text on it. Pale tints read as
		// a sketch; the point of the calendar is that the shape of the week is
		// visible from across the room.
		block: 'bg-[#c8cccf] text-[#24282b] hover:bg-[#b9bec2]'
	},
	vegi: {
		bar: 'bg-yellow-400',
		chip: 'bg-yellow-100 text-yellow-800',
		swatch: 'bg-yellow-400',
		block: 'bg-[#f6cb52] text-[#4a3a05] hover:bg-[#f0c13a]'
	},
	vegan: {
		bar: 'bg-green-500',
		chip: 'bg-green-100 text-green-800',
		swatch: 'bg-green-500',
		block: 'bg-[#8ccf98] text-[#153d1e] hover:bg-[#79c687]'
	}
};

export const MEAL_STATUSES: readonly MealStatus[] = ['nicht-geplant', 'offen', 'eingekauft'];
export const MEAL_TAGS: readonly MealTag[] = ['normal', 'vegi', 'vegan'];

/** Upper bounds, so one pasted essay cannot bloat every save from here on. */
export const META_LIMITS = {
	notes: 4000,
	persons: 2000,
	cooksPerMeal: 20,
	meals: 400
} as const;

/**
 * The colour a meal actually shows.
 *
 * An explicit tag wins; otherwise the recipe answers, so a vegan dish is
 * green without anybody having to say so. Shared by the list, the calendar
 * and the meal's own page — three places that must not disagree about what
 * colour a meal is.
 */
export function effectiveTag(meta: MealMeta, dietProfile: string | null): MealTag {
	if (meta.tag) return meta.tag;
	if (dietProfile === 'vegan') return 'vegan';
	if (dietProfile === 'vegetarian') return 'vegi';
	return 'normal';
}

export function defaultMeta(): MealMeta {
	return {
		tag: null,
		status: 'offen',
		cooks: [],
		notes: '',
		persons: null,
		startsAt: null,
		servedFrom: null,
		servedTo: null,
		blocks: null,
		recipe: null
	};
}

/**
 * The recipe a meal is actually cooked from.
 *
 * The camp's own version if it edited one, the library's otherwise. Every
 * consumer — quantities, shopping, budget, dossier — goes through here, so
 * an edit that changes the ingredients changes the shopping list too.
 */
export function mealRecipe(meta: MealMeta, recipeId: string | null): Recipe | undefined {
	return meta.recipe ?? recipeById(recipeId);
}

/** The key a meal's metadata is stored under. */
export function mealKey(dayIndex: number, slot: MealSlot): string {
	return `${dayIndex}:${slot}`;
}

/** True when nothing has been entered, so the entry can be dropped on save. */
export function metaIsEmpty(meta: MealMeta): boolean {
	const d = defaultMeta();
	return (
		meta.tag === d.tag &&
		meta.status === d.status &&
		meta.cooks.length === 0 &&
		meta.notes.trim() === '' &&
		meta.persons === null &&
		meta.startsAt === null &&
		meta.servedFrom === null &&
		meta.servedTo === null &&
		meta.blocks === null &&
		meta.recipe === null
	);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pick<T extends string>(
	value: unknown,
	allowed: readonly T[],
	fallback: T | null
): T | null {
	return typeof value === 'string' && (allowed as readonly string[]).includes(value)
		? (value as T)
		: fallback;
}

/** `HH:MM`, or null. Anything else is a value we would only redisplay wrongly. */
function asClock(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	return /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : null;
}

function asPersons(value: unknown): number | null {
	if (typeof value !== 'number' || !Number.isFinite(value)) return null;
	const n = Math.round(value);
	return n > 0 ? Math.min(n, META_LIMITS.persons) : null;
}

/**
 * Turns an untrusted entry into usable metadata.
 *
 * @param raw the stored value, of unknown shape
 * @param knownCooks ids the kitchen team still has; others are dropped,
 *   because an assignment to a member who has left is worse than none
 */
export function sanitizeMeta(raw: unknown, knownCooks: ReadonlySet<string>): MealMeta {
	if (!isRecord(raw)) return defaultMeta();
	const cooks = Array.isArray(raw.cooks)
		? raw.cooks
				.filter((id): id is string => typeof id === 'string' && knownCooks.has(id))
				.slice(0, META_LIMITS.cooksPerMeal)
		: [];
	return {
		tag: pick<MealTag>(raw.tag, MEAL_TAGS, null),
		status: pick<MealStatus>(raw.status, MEAL_STATUSES, 'offen') ?? 'offen',
		cooks: [...new Set(cooks)],
		notes: typeof raw.notes === 'string' ? raw.notes.slice(0, META_LIMITS.notes) : '',
		persons: asPersons(raw.persons),
		startsAt: asClock(raw.startsAt),
		servedFrom: asClock(raw.servedFrom),
		servedTo: asClock(raw.servedTo),
		blocks: sanitizeBlocks(raw.blocks),
		recipe: sanitizeMealRecipe(raw.recipe)
	};
}

/**
 * The camp's own version of a recipe, if it edited one for this meal.
 *
 * Validated with the same rules as an imported recipe: this travels through
 * the autosave and comes back from a server, so «it was ours when we wrote
 * it» is not a reason to trust the shape of it.
 */
function sanitizeMealRecipe(raw: unknown): Recipe | null {
	if (!isRecord(raw)) return null;
	const candidate = raw as unknown as Recipe;
	return validateCustomRecipe(candidate).length === 0 ? candidate : null;
}

/** Sanitizes a whole `day:slot → meta` map, dropping entries that say nothing. */
export function sanitizeMetaMap(
	raw: unknown,
	knownCooks: ReadonlySet<string>
): Record<string, MealMeta> {
	if (!isRecord(raw)) return {};
	const out: Record<string, MealMeta> = {};
	for (const [key, value] of Object.entries(raw).slice(0, META_LIMITS.meals)) {
		if (!/^\d{1,4}:[a-z]+$/.test(key)) continue;
		const meta = sanitizeMeta(value, knownCooks);
		if (!metaIsEmpty(meta)) out[key] = meta;
	}
	return out;
}

/** A plan's metadata map, or an empty one. Never throws, never returns null. */
export function metaMapOf(
	plan: { meta?: Record<string, MealMeta> } | null
): Record<string, MealMeta> {
	return plan?.meta ?? {};
}

/** The metadata of one meal — defaults when nothing was ever entered. */
export function readMeta(
	plan: { meta?: Record<string, MealMeta> } | null,
	dayIndex: number,
	slot: MealSlot
): MealMeta {
	return plan?.meta?.[mealKey(dayIndex, slot)] ?? defaultMeta();
}

/**
 * Applies a change to one meal's metadata, in place.
 *
 * The map is created on first write and the entry removed again once it says
 * nothing, so a plan only carries metadata somebody actually entered.
 */
export function writeMeta(
	plan: { meta?: Record<string, MealMeta> },
	dayIndex: number,
	slot: MealSlot,
	patch: Partial<MealMeta>
): void {
	const key = mealKey(dayIndex, slot);
	const next = { ...readMeta(plan, dayIndex, slot), ...patch };
	if (!plan.meta) plan.meta = {};
	if (metaIsEmpty(next)) delete plan.meta[key];
	else plan.meta[key] = next;
}
