import { afterEach, describe, expect, it } from 'vitest';
import { RECIPES } from './data';
import {
	allRecipes,
	isHidden,
	recipeById,
	recipesForSlot,
	setCustomRecipes,
	setHiddenRecipes
} from './registry';

afterEach(() => {
	setCustomRecipes([]);
	setHiddenRecipes([]);
});

describe('hidden recipes', () => {
	const first = RECIPES[0];

	it('are gone from the library and from the pickers', () => {
		expect(allRecipes().some((r) => r.id === first.id)).toBe(true);
		setHiddenRecipes([first.id]);
		expect(isHidden(first.id)).toBe(true);
		expect(allRecipes().some((r) => r.id === first.id)).toBe(false);
		expect(recipesForSlot(first.slot).some((r) => r.id === first.id)).toBe(false);
	});

	it('are still found by id, because a plan may already serve one', () => {
		setHiddenRecipes([first.id]);
		expect(recipeById(first.id)?.name).toBe(first.name);
	});

	it('come back when the kitchen changes its mind', () => {
		setHiddenRecipes([first.id]);
		setHiddenRecipes([]);
		expect(allRecipes().some((r) => r.id === first.id)).toBe(true);
	});
});

describe('allRecipes', () => {
	it('lets an own recipe override a built-in of the same id', () => {
		setCustomRecipes([{ ...RECIPES[0], name: 'Meine Fassung' }]);
		const found = allRecipes().filter((r) => r.id === RECIPES[0].id);
		expect(found).toHaveLength(1);
		expect(found[0].name).toBe('Meine Fassung');
	});
});
