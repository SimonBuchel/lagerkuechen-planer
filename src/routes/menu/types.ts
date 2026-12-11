/**
 * The shape the menu page hands to {@link MealCard}.
 *
 * Defined once here so the page and the card agree without either importing
 * the other's internals.
 */

import type { MealEvaluation } from '$lib/allergens/evaluate';
import type { MealDietStatus } from '$lib/menu/diet';
import type { RecipeFit } from '$lib/menu/fit';
import type { EquipmentWarning } from '$lib/quantities/kessel';
import type { ScaledRecipe } from '$lib/recipes/scale';
import type { Recipe } from '$lib/recipes/types';
import type { MealTime } from '$lib/menu/times';
import type { MealSlot } from '$lib/rules/types';

/** One meal slot of one day, with everything already computed for display. */
export interface MealView {
	slot: MealSlot;
	/** Id of the chosen recipe, or `null` when the slot is empty. */
	rid: string | null;
	recipe: Recipe | null;
	scaled: ScaledRecipe | null;
	diet: MealDietStatus | null;
	allergens: MealEvaluation | null;
	fit: RecipeFit | null;
	equip: EquipmentWarning[];
	/** Hints from the programme rules, e.g. "hiking day → something portable". */
	effects: { reason: string; rule: string }[];
	/** Core meals are shown every day; optional ones only when filled. */
	core: boolean;
	/** When the programme serves this meal, if it schedules it at all. */
	time: MealTime | null;
}
