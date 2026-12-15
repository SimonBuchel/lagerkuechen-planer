/**
 * Filtering the menu plan, as eCamp filters its programme.
 *
 * A fortnight is forty-odd meals. The questions a leader actually asks of
 * that list are narrow — what am *I* cooking, what is still not bought, which
 * days are vegetarian — and scrolling is a poor way to answer any of them.
 *
 * Pure, and tested: the list view decides what a row looks like, this decides
 * whether there is a row at all.
 */

import type { MealMeta, MealStatus, MealTag } from '$lib/menu/meta';

/** `null` on a field means "don't care", which is where every filter starts. */
export interface MenuFilter {
	/** An account id, or `null` for every cook. */
	cook: string | null;
	status: MealStatus | null;
	tag: MealTag | null;
}

export const EMPTY_FILTER: MenuFilter = { cook: null, status: null, tag: null };

export function filterIsEmpty(filter: MenuFilter): boolean {
	return filter.cook === null && filter.status === null && filter.tag === null;
}

/** Whether one meal survives the filter. */
export function matchesFilter(filter: MenuFilter, meta: MealMeta, tag: MealTag): boolean {
	if (filter.cook !== null && !meta.cooks.includes(filter.cook)) return false;
	if (filter.status !== null && meta.status !== filter.status) return false;
	if (filter.tag !== null && tag !== filter.tag) return false;
	return true;
}
