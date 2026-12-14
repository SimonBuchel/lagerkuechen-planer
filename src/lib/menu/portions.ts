/**
 * Scaling one meal for fewer (or more) people than the whole camp.
 *
 * A camp does not eat as one block every day: the Zvieri goes to the group
 * that is out hiking, and the Znacht on departure day feeds half the camp.
 * The quantity engine works from person *groups*, not a single number, so an
 * override cannot simply replace the head count — the mix of ages and roles
 * is what makes a portion a portion.
 *
 * So the groups are kept and thinned proportionally. Fifteen of forty-three
 * means every group keeps 15/43 of its people, and the weighting the engine
 * applies afterwards stays the one the camp actually has.
 */

import type { PersonGroup } from '../quantities/types';
import { totalHeadcount } from '../quantities/scale';

/**
 * The groups to scale one meal by.
 *
 * @param groups the camp's groups
 * @param persons the head count for this meal, or `null` for the whole camp
 * @returns the groups unchanged when there is no override, otherwise a copy
 *   thinned to `persons` people in the same proportions
 */
export function groupsForMeal(groups: PersonGroup[], persons: number | null): PersonGroup[] {
	const heads = totalHeadcount(groups);
	if (persons === null || persons <= 0 || heads <= 0 || persons === heads) return groups;
	const factor = persons / heads;
	return groups.map((g) => ({ ...g, count: g.count * factor }));
}
