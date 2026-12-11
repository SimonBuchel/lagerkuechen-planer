/**
 * Data-integrity rules for the recipe catalogue.
 *
 * These guard invariants the rest of the app relies on. The unit rule is not
 * cosmetic: the shopping list aggregates by `name|unit`, so one ingredient
 * measured in two units produces two positions with the same name — which used
 * to crash the shopping and dossier pages with a duplicate-key error and would
 * confuse anyone standing in the shop.
 */

import { describe, expect, it } from 'vitest';
import { allRecipes } from './registry';
import { ALLERGEN_KEYS } from '../allergens/data';
import { MENU_SLOTS } from '../menu/plan';

const recipes = allRecipes();

describe('recipe catalogue integrity', () => {
	it('has recipes at all', () => {
		expect(recipes.length).toBeGreaterThan(50);
	});

	it('uses every id exactly once', () => {
		const ids = recipes.map((r) => r.id);
		const duplicates = ids.filter((id, i) => ids.indexOf(id) !== i);
		expect(duplicates).toEqual([]);
	});

	it('measures each ingredient in exactly one unit', () => {
		const unitsByName = new Map<string, Set<string>>();
		for (const recipe of recipes) {
			for (const ingredient of recipe.ingredients) {
				const units = unitsByName.get(ingredient.name) ?? new Set<string>();
				units.add(ingredient.unit);
				unitsByName.set(ingredient.name, units);
			}
		}
		const conflicting = [...unitsByName.entries()]
			.filter(([, units]) => units.size > 1)
			.map(([name, units]) => `${name}: ${[...units].join(' / ')}`);
		expect(conflicting).toEqual([]);
	});

	it('gives every ingredient a positive amount', () => {
		for (const recipe of recipes) {
			for (const ingredient of recipe.ingredients) {
				const hasAmount =
					ingredient.baseKey !== undefined ||
					(ingredient.amountPerPerson !== undefined && ingredient.amountPerPerson > 0);
				expect(hasAmount, `${recipe.id} / ${ingredient.name}`).toBe(true);
			}
		}
	});

	it('uses only allergens from the controlled list', () => {
		for (const recipe of recipes) {
			for (const ingredient of recipe.ingredients) {
				for (const allergen of ingredient.allergens) {
					expect(ALLERGEN_KEYS.has(allergen), `${recipe.id} / ${allergen}`).toBe(true);
				}
			}
		}
	});

	it('assigns every recipe to a known meal slot', () => {
		for (const recipe of recipes) {
			expect(MENU_SLOTS, recipe.id).toContain(recipe.slot);
		}
	});

	it('gives every recipe a name, ingredients and steps', () => {
		for (const recipe of recipes) {
			expect(recipe.name.trim().length, recipe.id).toBeGreaterThan(0);
			expect(recipe.ingredients.length, recipe.id).toBeGreaterThan(0);
			expect(recipe.steps.length, recipe.id).toBeGreaterThan(0);
		}
	});
});
