import { describe, expect, it } from 'vitest';
import { autoAssign, MENU_SLOTS, moveMeal, type MenuPlan } from './plan';
import { recipeById } from '../recipes/registry';
import { recipeIsHeavy } from './diet';
import type { MealSlot } from '../rules/types';

function emptyPlan(n: number) {
	const slots = () =>
		Object.fromEntries(MENU_SLOTS.map((s) => [s, null])) as Record<MealSlot, string | null>;
	return { days: Array.from({ length: n }, () => ({ date: null, slots: slots() })) };
}

describe('autoAssign smart planning', () => {
	it('never assigns an oven dish when the kitchen has no oven', () => {
		const plan = autoAssign(emptyPlan(8), { exclude: (r) => r.cooking.brauchtOfen });
		for (const d of plan.days) {
			for (const slot of ['zmittag', 'znacht'] as MealSlot[]) {
				const r = recipeById(d.slots[slot]);
				if (r) expect(r.cooking.brauchtOfen).toBe(false);
			}
		}
	});

	it('does not put heavy mains on consecutive days', () => {
		const plan = autoAssign(emptyPlan(10), {});
		const maxHeavyRun = (slot: MealSlot) => {
			let run = 0;
			let max = 0;
			for (const d of plan.days) {
				const r = recipeById(d.slots[slot]);
				run = r && recipeIsHeavy(r) ? run + 1 : 0;
				max = Math.max(max, run);
			}
			return max;
		};
		expect(maxHeavyRun('zmittag')).toBeLessThanOrEqual(1);
		expect(maxHeavyRun('znacht')).toBeLessThanOrEqual(1);
	});

	it('does not plan dessert or Zvieri on every day by default', () => {
		const plan = autoAssign(emptyPlan(8), {});
		const withDessert = plan.days.filter((d) => d.slots.dessert).length;
		const withZvieri = plan.days.filter((d) => d.slots.zvieri).length;
		expect(withDessert).toBeLessThan(plan.days.length);
		expect(withZvieri).toBe(0); // none unless the caller marks active days
	});
});

describe('recipeIsHeavy', () => {
	it('flags rich dishes and clears light ones', () => {
		expect(recipeIsHeavy(recipeById('aelplermagronen')!)).toBe(true);
		expect(recipeIsHeavy(recipeById('gemuesecurry-reis')!)).toBe(false);
	});
});

describe('autoAssign respects the eater profiles', () => {
	const slots: MealSlot[] = ['zmorge', 'zmittag', 'znacht'];

	function allergensOf(id: string | null): string[] {
		const r = recipeById(id);
		return r ? r.ingredients.flatMap((i) => i.allergens) : [];
	}

	it('never auto-plans a dish containing an anaphylaxis allergen', () => {
		const plan = autoAssign(emptyPlan(10), {
			allergies: [{ pseudonym: 'TN-07', allergens: ['erdnuesse'], severity: 'anaphylaxie' }]
		});
		for (const day of plan.days) {
			for (const slot of slots) {
				expect(allergensOf(day.slots[slot])).not.toContain('erdnuesse');
			}
		}
	});

	it('still fills every core meal while avoiding the allergen', () => {
		const plan = autoAssign(emptyPlan(7), {
			allergies: [{ pseudonym: 'TN-01', allergens: ['schalenfruechte'], severity: 'anaphylaxie' }]
		});
		for (const day of plan.days) {
			for (const slot of slots) {
				expect(day.slots[slot]).not.toBeNull();
			}
		}
	});

	it('prefers dishes without an allergen even for a mere allergy', () => {
		const withProfile = autoAssign(emptyPlan(10), {
			allergies: [{ pseudonym: 'TN-02', allergens: ['erdnuesse'], severity: 'allergie' }]
		});
		const hits = withProfile.days.filter((d) =>
			slots.some((s) => allergensOf(d.slots[s]).includes('erdnuesse'))
		).length;
		const blind = autoAssign(emptyPlan(10), {});
		const blindHits = blind.days.filter((d) =>
			slots.some((s) => allergensOf(d.slots[s]).includes('erdnuesse'))
		).length;
		expect(hits).toBeLessThanOrEqual(blindHits);
	});

	it('avoids pork for someone who does not eat it', () => {
		const plan = autoAssign(emptyPlan(10), {
			allergies: [
				{
					pseudonym: 'TN-03',
					allergens: [],
					severity: 'unvertraeglichkeit',
					habits: ['kein_schweinefleisch']
				}
			]
		});
		const pork = /schwein|speck|schinken|salami|cervelat|wienerli|bratwurst|fleischk[äa]se/i;
		const blind = autoAssign(emptyPlan(10), {});
		const count = (p: typeof plan) =>
			p.days.filter((d) =>
				slots.some((s) => {
					const r = recipeById(d.slots[s]);
					return r ? r.ingredients.some((i) => pork.test(i.name)) : false;
				})
			).length;
		expect(count(plan)).toBeLessThanOrEqual(count(blind));
	});
});

describe('moveMeal', () => {
	function plan(): MenuPlan {
		return {
			days: [
				{
					date: null,
					slots: {
						zmorge: 'a',
						zmittag: 'b',
						zvieri: null,
						znacht: null,
						dessert: null,
						snack: null
					}
				},
				{
					date: null,
					slots: {
						zmorge: 'c',
						zmittag: null,
						zvieri: null,
						znacht: null,
						dessert: null,
						snack: null
					}
				}
			],
			meta: {
				'0:zmorge': {
					tag: 'vegan',
					status: 'offen',
					cooks: [],
					notes: 'A',
					persons: null,
					startsAt: null,
					blocks: null
				},
				'0:zmittag': {
					tag: null,
					status: 'eingekauft',
					cooks: [],
					notes: 'B',
					persons: null,
					startsAt: null,
					blocks: null
				}
			}
		} as unknown as MenuPlan;
	}

	it('swaps two dishes that both exist', () => {
		const p = plan();
		moveMeal(p, { dayIndex: 0, slot: 'zmorge' }, { dayIndex: 0, slot: 'zmittag' });
		expect(p.days[0].slots.zmorge).toBe('b');
		expect(p.days[0].slots.zmittag).toBe('a');
	});

	it('takes the planning with the dish', () => {
		const p = plan();
		moveMeal(p, { dayIndex: 0, slot: 'zmorge' }, { dayIndex: 0, slot: 'zmittag' });
		expect(p.meta?.['0:zmittag']?.notes).toBe('A');
		expect(p.meta?.['0:zmorge']?.notes).toBe('B');
	});

	it('leaves the empty slot empty when only one side had a dish', () => {
		const p = plan();
		moveMeal(p, { dayIndex: 0, slot: 'zmorge' }, { dayIndex: 1, slot: 'zmittag' });
		expect(p.days[0].slots.zmorge).toBeNull();
		expect(p.days[1].slots.zmittag).toBe('a');
		// And no metadata is left behind on the slot the dish came from.
		expect(p.meta?.['0:zmorge']).toBeUndefined();
		expect(p.meta?.['1:zmittag']?.notes).toBe('A');
	});

	it('does nothing when there is no dish to move, or nowhere to move it', () => {
		const p = plan();
		moveMeal(p, { dayIndex: 1, slot: 'zmittag' }, { dayIndex: 0, slot: 'zmorge' });
		expect(p.days[0].slots.zmorge).toBe('a');
		moveMeal(p, { dayIndex: 0, slot: 'zmorge' }, { dayIndex: 0, slot: 'zmorge' });
		expect(p.days[0].slots.zmorge).toBe('a');
		moveMeal(p, { dayIndex: 0, slot: 'zmorge' }, { dayIndex: 9, slot: 'zmorge' });
		expect(p.days[0].slots.zmorge).toBe('a');
	});
});
