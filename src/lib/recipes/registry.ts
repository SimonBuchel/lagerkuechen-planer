/**
 * Recipe registry (Phase 6): the single source of truth for "all recipes",
 * merging the built-in collection with the user's own library that grows over
 * the years. Kept as a plain module (no runes) so the pure engines stay
 * unit-testable; the UI hydrates the custom set from storage at startup.
 */

import { RECIPES } from './data';
import type { Recipe } from './types';
import type { MealSlot } from '../rules/types';

let customRecipes: Recipe[] = [];

/**
 * Built-in recipes this kitchen has thrown out of its library.
 *
 * A built-in cannot be deleted — it lives in the code, and the next camp on
 * the next browser gets it back. What a camp means by "löschen" is "stop
 * offering me this", so that is what it does: the recipe stays reachable by
 * id, because a plan may already point at it, but it is gone from the
 * library and from every picker.
 */
let hiddenRecipes = new Set<string>();

export function setHiddenRecipes(ids: Iterable<string>): void {
	hiddenRecipes = new Set(ids);
}

export function getHiddenRecipes(): string[] {
	return [...hiddenRecipes];
}

export function isHidden(id: string): boolean {
	return hiddenRecipes.has(id);
}

/** Replaces the custom recipe set (called by the UI after loading from storage). */
export function setCustomRecipes(recipes: Recipe[]): void {
	customRecipes = recipes;
}

/** The user's own recipes currently registered. */
export function getCustomRecipes(): Recipe[] {
	return customRecipes;
}

/** Built-in recipes followed by the user's own (custom wins on id clash). */
export function allRecipes(): Recipe[] {
	const byId = new Map<string, Recipe>();
	for (const r of RECIPES) byId.set(r.id, r);
	for (const r of customRecipes) byId.set(r.id, r);
	return [...byId.values()].filter((r) => !hiddenRecipes.has(r.id));
}

/**
 * Looks up a recipe by id across built-in and custom recipes.
 *
 * Hidden recipes are still found: a plan that already serves one must keep
 * showing what it serves. Hiding is about what is *offered*, not about what
 * exists.
 */
export function recipeById(id: string | null): Recipe | undefined {
	if (!id) return undefined;
	return customRecipes.find((r) => r.id === id) ?? RECIPES.find((r) => r.id === id);
}

/** All recipes (built-in + custom) available for a given meal slot. */
export function recipesForSlot(slot: MealSlot): Recipe[] {
	return allRecipes().filter((r) => r.slot === slot);
}
