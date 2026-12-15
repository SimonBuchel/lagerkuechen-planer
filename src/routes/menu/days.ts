/**
 * Everything the menu views show, computed once.
 *
 * The list and the calendar are two readings of the same thing, so they must
 * not each work it out. Before this existed they did, and the two had already
 * started to disagree about what counts as a warning.
 *
 * Pure: it takes the camp and gives back day views, and nothing in here
 * touches a store or the DOM. That is also why it is testable.
 */

import { evaluateMeal } from '$lib/allergens/evaluate';
import { mealDietStatus, vegiShare } from '$lib/menu/diet';
import { recipeFit } from '$lib/menu/fit';
import { CORE_SLOTS, MENU_SLOTS, type MenuPlan } from '$lib/menu/plan';
import { mealRecipe, readMeta } from '$lib/menu/meta';
import { mealTimeFor } from '$lib/menu/times';
import { checkEquipment } from '$lib/quantities/kessel';
import { totalHeadcount } from '$lib/quantities/scale';
import { scaleRecipe } from '$lib/recipes/scale';
import { mealGapWarnings } from '$lib/rules/checks';
import type { ParsedProgram } from '$lib/parser/types';
import type { ActivityLevel } from '$lib/quantities/types';
import type { MealSlot, RuleHit } from '$lib/rules/types';
import type { CampContext } from '$lib/stores/session.svelte';
import type { MealView } from './types';

/** One day, with its meals and whatever the rules had to say about it. */
export interface DayView {
	index: number;
	date: string | null;
	activity: ActivityLevel;
	meals: MealView[];
	notes: { reason: string; rule: string }[];
	gaps: string[];
}

/** A hiking day eats like a hiking day, whatever the camp's default says. */
export function activityForDay(hits: RuleHit[], fallback: ActivityLevel): ActivityLevel {
	if (hits.some((h) => h.ruleId === 'wanderung')) return 'sport';
	if (hits.some((h) => h.ruleId === 'lagerbau')) return 'bau';
	return fallback;
}

/** The serving times the programme itself gives for a day. */
function mealTimes(program: ParsedProgram, dayIndex: number): string[] {
	return (program.days[dayIndex]?.blocks ?? [])
		.filter((b) => b.category === 'ES' && b.start)
		.map((b) => b.start as string);
}

export function buildDayViews(
	program: ParsedProgram | null,
	plan: MenuPlan | null,
	ctx: CampContext,
	ruleHits: RuleHit[][]
): DayView[] {
	if (!program || !plan) return [];
	const heads = totalHeadcount(ctx.groups);
	const vegi = vegiShare(ctx.diet.vegetarisch, ctx.diet.vegan, heads);

	return plan.days.map((d, i) => {
		const hits = ruleHits[i] ?? [];
		const activity = activityForDay(hits, ctx.activity);

		const meals = MENU_SLOTS.map((slot): MealView => {
			const rid = d.slots[slot];
			const recipe = mealRecipe(readMeta(plan, i, slot), rid) ?? null;
			const effects = hits.flatMap((h) =>
				h.effects.filter((e) => e.slot === slot).map((e) => ({ reason: e.reason, rule: h.label }))
			);
			const scaled = recipe
				? scaleRecipe(recipe, {
						groups: ctx.groups,
						activity,
						diet: ctx.diet,
						isFirstDay: i === 0
					})
				: null;
			const allergens = scaled
				? evaluateMeal(
						scaled.ingredients.map((x) => ({ name: x.name, allergens: x.allergens })),
						ctx.allergies
					)
				: null;
			return {
				slot,
				rid,
				recipe,
				scaled,
				diet: recipe ? mealDietStatus(recipe, vegi) : null,
				allergens,
				// An empty list rather than null: "no warnings" and "nothing to
				// check" look the same to a view, and that is one case fewer.
				equip: scaled ? checkEquipment(scaled.cooking, ctx.equipment) : [],
				effects,
				/** Core meals are shown every day; optional ones only when filled. */
				core: (CORE_SLOTS as readonly MealSlot[]).includes(slot),
				// Allergen *and* habit conflicts, the measure the planner sorts by.
				fit: recipe ? recipeFit(recipe, ctx.allergies) : null,
				// When the programme serves it — a cook plans backwards from that.
				time: mealTimeFor(program.days[i], slot)
			};
		});

		return {
			index: i,
			date: d.date,
			activity,
			meals,
			notes: hits.flatMap((h) =>
				h.effects.filter((e) => !e.slot).map((e) => ({ reason: e.reason, rule: h.label }))
			),
			gaps: mealGapWarnings(mealTimes(program, i))
		};
	});
}

/** The meals a day actually shows: the core ones, plus any filled extra. */
export function visibleMeals(day: { meals: MealView[] }): MealView[] {
	return day.meals.filter((m) => m.core || m.recipe);
}

/**
 * The slots a day shows, in order: the core meals always, an optional one
 * only when it has a dish. The same rule {@link visibleMeals} applies, from
 * the plan alone — a single meal's page has no day view to count through.
 */
export function shownSlots(plan: MenuPlan | null, dayIndex: number): MealSlot[] {
	const day = plan?.days[dayIndex];
	if (!day) return [];
	return MENU_SLOTS.filter(
		(slot) => (CORE_SLOTS as readonly MealSlot[]).includes(slot) || day.slots[slot]
	);
}

/**
 * The number eCamp prints in front of a block: its position within the day,
 * counting from one. Falls back to 1 for a meal that is not shown at all,
 * which only happens while a dish is being cleared.
 */
export function mealOrdinal(plan: MenuPlan | null, dayIndex: number, slot: MealSlot): number {
	const index = shownSlots(plan, dayIndex).indexOf(slot);
	return index >= 0 ? index + 1 : 1;
}
