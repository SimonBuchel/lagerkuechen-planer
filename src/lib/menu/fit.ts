/**
 * How well a recipe fits the actual group (user feedback: the planner has to
 * *avoid* allergens and habits, not only warn about them afterwards).
 *
 * The menu page already evaluated a chosen meal against the allergy profiles.
 * What was missing is the other direction: turning that evaluation into a
 * **penalty the auto-planner can sort by**, plus a hard block for anaphylaxis.
 *
 * Pure functions over recipe data — no DB, no DOM, fully unit-tested.
 */

import type { Allergen, AllergyProfile, Severity } from '../allergens/types';
import { mealAllergenSources } from '../allergens/evaluate';
import { habitPattern, type DietHabit } from '../diet/habits';
import type { Recipe } from '../recipes/types';

/** One person's conflicts with one dish. */
export interface RecipeConflict {
	pseudonym: string;
	severity: Severity;
	/** This person's allergens that the dish actually contains. */
	allergens: Allergen[];
	/** This person's habits that the dish violates. */
	habits: DietHabit[];
	/** Ingredients causing the conflict — the candidates to swap out. */
	offendingIngredients: string[];
}

export interface RecipeFit {
	conflicts: RecipeConflict[];
	/**
	 * Pseudonyms with an anaphylaxis-level conflict. A dish listed here must not
	 * be auto-planned at all: the risk is not a matter of preference.
	 */
	blocking: string[];
	/** 0 = fits everyone. Higher = worse. Used as a sort key by the planner. */
	penalty: number;
}

/** Penalty per conflicting person, by severity (anaphylaxis dominates). */
const SEVERITY_PENALTY: Record<Severity, number> = {
	anaphylaxie: 1000,
	allergie: 250,
	unvertraeglichkeit: 80
};

/** Penalty per violated habit. Preferences matter, but far less than health. */
const HABIT_PENALTY = 40;

/**
 * Evaluates one recipe against every eater profile.
 *
 * A dish that offers a vegetarian variant gets its meat/fish-related penalty
 * halved: the offending ingredient is swappable in practice, so the dish is
 * still a reasonable choice for the group.
 */
export function recipeFit(recipe: Recipe, profiles: AllergyProfile[] = []): RecipeFit {
	if (profiles.length === 0) return { conflicts: [], blocking: [], penalty: 0 };

	const sources = mealAllergenSources(
		recipe.ingredients.map((i) => ({ name: i.name, allergens: i.allergens }))
	);
	const names = recipe.ingredients.map((i) => i.name);
	const swappable = new Set(
		recipe.ingredients
			.filter((i) => i.dietClass === 'meat' || i.dietClass === 'fish')
			.map((i) => i.name)
	);
	const hasVegiVariant = recipe.vegiVariante === true;

	const conflicts: RecipeConflict[] = [];
	const blocking: string[] = [];
	let penalty = 0;

	for (const profile of profiles) {
		const allergens = profile.allergens.filter((a) => sources.has(a));
		const offending = new Set(allergens.flatMap((a) => sources.get(a) ?? []));

		const habits: DietHabit[] = [];
		for (const habit of profile.habits ?? []) {
			const pattern = habitPattern(habit);
			if (!pattern) continue; // portion-size habits say nothing about ingredients
			const hits = names.filter((n) => pattern.test(n));
			if (hits.length > 0) {
				habits.push(habit);
				for (const h of hits) offending.add(h);
			}
		}

		if (allergens.length === 0 && habits.length === 0) continue;

		const offendingIngredients = [...offending];
		conflicts.push({
			pseudonym: profile.pseudonym,
			severity: profile.severity,
			allergens,
			habits,
			offendingIngredients
		});

		if (allergens.length > 0 && profile.severity === 'anaphylaxie') {
			blocking.push(profile.pseudonym);
		}

		// Only a swap of the offending ingredient would help, so the discount
		// applies when every offending ingredient is a meat/fish the recipe can
		// already replace with its vegetarian variant.
		const allSwappable =
			hasVegiVariant &&
			offendingIngredients.length > 0 &&
			offendingIngredients.every((n) => swappable.has(n));

		let personPenalty = 0;
		if (allergens.length > 0) personPenalty += SEVERITY_PENALTY[profile.severity];
		personPenalty += habits.length * HABIT_PENALTY;
		// An anaphylaxis conflict is never discounted — cross-contamination risk
		// does not go away just because a variant exists.
		if (allSwappable && profile.severity !== 'anaphylaxie') personPenalty /= 2;

		penalty += personPenalty;
	}

	return { conflicts, blocking, penalty };
}

/**
 * True when the dish triggers an anaphylaxis-level allergen. The auto-planner
 * must never choose such a dish by itself; the user can still set it by hand and
 * then gets the existing hard warning.
 */
export function recipeIsBlocked(recipe: Recipe, profiles: AllergyProfile[] = []): boolean {
	return recipeFit(recipe, profiles).blocking.length > 0;
}
