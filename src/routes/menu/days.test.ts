import { describe, expect, it } from 'vitest';
import { mealOrdinal, shownSlots, visibleMeals } from './days';
import type { MenuPlan } from '$lib/menu/plan';
import type { MealView } from './types';

function planWith(slots: Partial<Record<string, string | null>>): MenuPlan {
	return {
		days: [
			{
				date: null,
				slots: {
					zmorge: null,
					zmittag: null,
					zvieri: null,
					znacht: null,
					dessert: null,
					...slots
				}
			}
		]
	} as unknown as MenuPlan;
}

describe('shownSlots', () => {
	it('shows the core meals even when they are empty', () => {
		expect(shownSlots(planWith({}), 0)).toEqual(['zmorge', 'zmittag', 'znacht']);
	});

	it('adds an optional meal once it has a dish', () => {
		expect(shownSlots(planWith({ zvieri: 'r1' }), 0)).toEqual([
			'zmorge',
			'zmittag',
			'zvieri',
			'znacht'
		]);
	});

	it('is empty for a day the plan does not have', () => {
		expect(shownSlots(planWith({}), 7)).toEqual([]);
		expect(shownSlots(null, 0)).toEqual([]);
	});
});

describe('mealOrdinal', () => {
	it('counts from one, in the order the day is shown', () => {
		const plan = planWith({});
		expect(mealOrdinal(plan, 0, 'zmorge')).toBe(1);
		expect(mealOrdinal(plan, 0, 'zmittag')).toBe(2);
		expect(mealOrdinal(plan, 0, 'znacht')).toBe(3);
	});

	it('shifts the later meals when an optional one is filled', () => {
		const plan = planWith({ zvieri: 'r1' });
		expect(mealOrdinal(plan, 0, 'zmittag')).toBe(2);
		expect(mealOrdinal(plan, 0, 'zvieri')).toBe(3);
		expect(mealOrdinal(plan, 0, 'znacht')).toBe(4);
	});

	it('falls back to one for a meal that is not shown', () => {
		expect(mealOrdinal(planWith({}), 0, 'zvieri')).toBe(1);
	});
});

describe('visibleMeals', () => {
	it('keeps a core meal and a filled extra, drops an empty extra', () => {
		const meals = [
			{ slot: 'zmorge', core: true, recipe: null },
			{ slot: 'zvieri', core: false, recipe: null },
			{ slot: 'zvieri', core: false, recipe: { id: 'r1' } }
		] as unknown as MealView[];
		expect(visibleMeals({ meals }).map((m) => m.slot)).toEqual(['zmorge', 'zvieri']);
	});
});
