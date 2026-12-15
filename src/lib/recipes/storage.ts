/**
 * Client-side persistence for the user's recipe library (Phase 6). Stored in
 * localStorage and registered into the runtime registry so the whole app
 * (menu, quantities, shopping) sees the custom recipes.
 */

import { importRecipes } from './library';
import { getHiddenRecipes, setCustomRecipes, setHiddenRecipes } from './registry';
import type { Recipe } from './types';

const KEY = 'custom-recipes';
const HIDDEN_KEY = 'hidden-recipes';

/** Loads custom recipes from storage and registers them. Returns the list. */
export function loadCustomRecipes(): Recipe[] {
	if (typeof localStorage === 'undefined') return [];
	loadHiddenRecipes();
	try {
		const raw = localStorage.getItem(KEY);
		if (!raw) return [];
		const { recipes } = importRecipes(raw);
		setCustomRecipes(recipes);
		return recipes;
	} catch {
		return [];
	}
}

/** The built-ins this browser has hidden, registered for the running app. */
export function loadHiddenRecipes(): string[] {
	if (typeof localStorage === 'undefined') return [];
	try {
		const raw = localStorage.getItem(HIDDEN_KEY);
		const parsed: unknown = raw ? JSON.parse(raw) : [];
		const ids = Array.isArray(parsed)
			? parsed.filter((x): x is string => typeof x === 'string')
			: [];
		setHiddenRecipes(ids);
		return ids;
	} catch {
		setHiddenRecipes([]);
		return [];
	}
}

export function saveHiddenRecipes(ids: Iterable<string>): void {
	setHiddenRecipes(ids);
	if (typeof localStorage === 'undefined') return;
	try {
		localStorage.setItem(HIDDEN_KEY, JSON.stringify(getHiddenRecipes()));
	} catch {
		/* ignore quota errors */
	}
}

/** Persists custom recipes and registers them for the running app. */
export function saveCustomRecipes(recipes: Recipe[]): void {
	setCustomRecipes(recipes);
	if (typeof localStorage === 'undefined') return;
	try {
		localStorage.setItem(KEY, JSON.stringify(recipes));
	} catch {
		/* ignore quota errors */
	}
}
