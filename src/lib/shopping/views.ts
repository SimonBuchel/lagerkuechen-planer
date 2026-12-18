/**
 * The shopping list in several arrangements (user feedback: one list is not
 * enough — it has to be sortable by food category *and* by the day the food is
 * actually used).
 *
 * `buildShoppingList` produces the canonical structure: shopping runs, each
 * grouped by store category. These are pure re-arrangements of that same data,
 * so every view shows identical quantities and the tick marks stay consistent.
 */

import { STORE_LABELS, STORE_ORDER } from './types';
import type { ItemUsage, ShoppingItem, ShoppingList, StoreCategory } from './types';

/** An item plus the shopping run it belongs to, so a flat view stays traceable. */
export interface PlacedItem extends ShoppingItem {
	runId: string;
	runLabel: string;
	/** Stable identity across all views, used for the tick marks. */
	key: string;
}

/**
 * The canonical key of a position, identical in every view.
 *
 * The unit is part of the identity: the same ingredient can legitimately be
 * bought in two units (wraps by the piece, flour by weight), and two positions
 * sharing a key would collide in the tick marks and break keyed list rendering.
 */
export function itemKey(runId: string, name: string, unit: string): string {
	return `${runId}|${name}|${unit}`;
}

/** Every item of the list, flattened, with its run attached. */
export function allItems(list: ShoppingList): PlacedItem[] {
	const out: PlacedItem[] = [];
	for (const run of list.runs) {
		for (const cat of run.byCategory) {
			for (const item of cat.items) {
				out.push({
					...item,
					runId: run.id,
					runLabel: run.label,
					key: itemKey(run.id, item.name, item.unit)
				});
			}
		}
	}
	return out;
}

/** Total number of positions in the list. */
export function itemCount(list: ShoppingList): number {
	return list.runs.reduce((n, r) => n + r.byCategory.reduce((m, c) => m + c.items.length, 0), 0);
}

// --------------------------------------------------------------------------
// View 1: by food category (walk the shop once, all runs together)
// --------------------------------------------------------------------------

export interface CategoryGroup {
	category: StoreCategory;
	label: string;
	items: PlacedItem[];
}

/**
 * Groups the whole camp's shopping by store category — Früchte & Gemüse,
 * Fleisch, Trocken … — in walk order. Use this when doing one big shop.
 */
export function byStoreCategory(list: ShoppingList): CategoryGroup[] {
	const map = new Map<StoreCategory, PlacedItem[]>();
	for (const item of allItems(list)) {
		const bucket = map.get(item.category) ?? [];
		bucket.push(item);
		map.set(item.category, bucket);
	}
	return STORE_ORDER.filter((c) => map.has(c)).map((category) => ({
		category,
		label: STORE_LABELS[category],
		items: (map.get(category) ?? []).sort((a, b) => a.name.localeCompare(b.name, 'de-CH'))
	}));
}

// --------------------------------------------------------------------------
// View 2: by the day the food is used
// --------------------------------------------------------------------------

/** One ingredient as needed on a single day. */
export interface DayNeed {
	name: string;
	category: StoreCategory;
	unit: 'g' | 'ml' | 'stk';
	/** Amount needed on this day only. */
	amount: number;
	/** The meals of that day using it, e.g. ["Zmittag – Hörnli"]. */
	meals: string[];
	/** The run this item is bought in, so you know when to buy it. */
	runLabel: string;
}

export interface UsageDayGroup {
	dayIndex: number;
	date: string | null;
	needs: DayNeed[];
}

function mealLabel(usage: ItemUsage, slotLabels: Record<string, string>): string {
	const slot = slotLabels[usage.slot] ?? usage.slot;
	return `${slot} – ${usage.recipeName}`;
}

/**
 * Groups the shopping by **usage day**: what has to be on hand on which date.
 *
 * Amounts here are the amounts *consumed* that day, not the packages bought —
 * a 5 kg sack of rice is bought once but used on four days, so summing this
 * view's amounts gives the net requirement, not the purchase.
 */
export function byUsageDay(
	list: ShoppingList,
	slotLabels: Record<string, string> = {}
): UsageDayGroup[] {
	// dayIndex -> "name|unit" -> need
	const days = new Map<number, { date: string | null; needs: Map<string, DayNeed> }>();

	for (const item of allItems(list)) {
		for (const usage of item.usages) {
			const day = days.get(usage.dayIndex) ?? {
				date: usage.date,
				needs: new Map<string, DayNeed>()
			};
			if (day.date === null && usage.date !== null) day.date = usage.date;
			const key = `${item.name}|${item.unit}`;
			const existing = day.needs.get(key);
			const label = mealLabel(usage, slotLabels);
			if (existing) {
				existing.amount += usage.amount;
				if (!existing.meals.includes(label)) existing.meals.push(label);
			} else {
				day.needs.set(key, {
					name: item.name,
					category: item.category,
					unit: item.unit,
					amount: usage.amount,
					meals: [label],
					runLabel: item.runLabel
				});
			}
			days.set(usage.dayIndex, day);
		}
	}

	return [...days.entries()]
		.sort((a, b) => a[0] - b[0])
		.map(([dayIndex, day]) => ({
			dayIndex,
			date: day.date,
			needs: [...day.needs.values()].sort(
				(a, b) =>
					STORE_ORDER.indexOf(a.category) - STORE_ORDER.indexOf(b.category) ||
					a.name.localeCompare(b.name, 'de-CH')
			)
		}));
}

/** One ingredient, totalled over every run that buys it. */
export interface MergedItem {
	name: string;
	unit: ShoppingItem['unit'];
	category: StoreCategory;
	/** Packs to buy over the whole camp. */
	packs: number;
	packLabel: string;
	/** The runs it appears on, in order, so one line can say «3 Einkäufe». */
	runs: string[];
}

/**
 * The same ingredient on one line, however many runs buy it.
 *
 * The run-by-run arrangement is right for shopping: you buy the potatoes on
 * Tuesday and again on Friday. It is wrong for handing the shopping out —
 * whoever fetches the potatoes fetches all of them, and three «Kartoffeln»
 * lines are three chances to assign them to three different people.
 */
export function mergeAcrossRuns(items: readonly PlacedItem[]): MergedItem[] {
	const merged: MergedItem[] = [];
	const at = new Map<string, number>();
	for (const item of items) {
		const key = `${item.name}|${item.unit}`;
		const index = at.get(key);
		if (index === undefined) {
			at.set(key, merged.length);
			merged.push({
				name: item.name,
				unit: item.unit,
				category: item.category,
				packs: item.packs,
				packLabel: item.packLabel,
				runs: [item.runLabel]
			});
			continue;
		}
		const seen = merged[index];
		seen.packs += item.packs;
		if (!seen.runs.includes(item.runLabel)) seen.runs.push(item.runLabel);
	}
	return merged;
}
