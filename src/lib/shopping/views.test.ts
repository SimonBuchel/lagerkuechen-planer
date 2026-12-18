import { describe, expect, it } from 'vitest';
import { buildShoppingList, type ShoppingContext } from './aggregate';
import {
	allItems,
	byStoreCategory,
	byUsageDay,
	itemCount,
	itemKey,
	mergeAcrossRuns,
	type PlacedItem
} from './views';
import { STORE_ORDER, type ItemUsage } from './types';
import type { MenuPlan } from '../menu/plan';
import type { DietComposition, PersonGroup } from '../quantities/types';

const groups: PersonGroup[] = [{ role: 'teilnehmende', ageBand: '11-14', count: 30 }];
const noDiet: DietComposition = { vegetarisch: 0, vegan: 0, halal: 0, koscher: 0 };

const ctx: ShoppingContext = {
	groups,
	diet: noDiet,
	activity: 'normal',
	equipment: { gasbrenner: 4, kesselLiter: [50], backofen: true, kuehlkapazitaetLiter: 500 }
};

/** Four days, a different dish at lunch and dinner, with real dates. */
function plan(): MenuPlan {
	const dishes: [string, string][] = [
		['spaghetti-bolognese', 'risotto-gemuese'],
		['hoernli-hacksauce', 'spaghetti-bolognese'],
		['spaghetti-bolognese', 'risotto-gemuese'],
		['risotto-gemuese', 'hoernli-hacksauce']
	];
	return {
		days: dishes.map(([lunch, dinner], i) => ({
			date: `2026-07-0${i + 1}`,
			slots: {
				zmorge: null,
				zmittag: lunch,
				zvieri: null,
				znacht: dinner,
				dessert: null,
				snack: null,
				mitternachtssnack: null
			}
		}))
	};
}

const dates = plan().days.map((d) => d.date);
const list = buildShoppingList(plan(), ctx, { dates });

describe('shopping list views', () => {
	it('keeps every item reachable from the flat view', () => {
		expect(allItems(list).length).toBe(itemCount(list));
		expect(itemCount(list)).toBeGreaterThan(0);
	});

	it('gives every item a stable key tied to its run', () => {
		for (const item of allItems(list)) {
			expect(item.key).toBe(itemKey(item.runId, item.name, item.unit));
		}
		// Keys are unique, so a tick mark can never apply to two positions.
		const keys = allItems(list).map((i) => i.key);
		expect(new Set(keys).size).toBe(keys.length);
	});

	it('records which meals consume an item', () => {
		const spaghetti = allItems(list).find((i) => i.name === 'Spaghetti');
		expect(spaghetti).toBeDefined();
		expect(spaghetti!.usages.length).toBeGreaterThan(0);
		for (const u of spaghetti!.usages) {
			expect(u.recipeName).toBeTruthy();
			expect(u.amount).toBeGreaterThan(0);
			expect(u.dayIndex).toBeGreaterThanOrEqual(0);
		}
	});

	it('the usages add up to the needed amount', () => {
		for (const item of allItems(list)) {
			const sum = item.usages.reduce((n, u) => n + u.amount, 0);
			expect(sum).toBeCloseTo(item.needed, 5);
		}
	});

	describe('byStoreCategory', () => {
		const groupsByCat = byStoreCategory(list);

		it('loses no item', () => {
			const total = groupsByCat.reduce((n, g) => n + g.items.length, 0);
			expect(total).toBe(itemCount(list));
		});

		it('follows the walk order of the shop', () => {
			const order = groupsByCat.map((g) => STORE_ORDER.indexOf(g.category));
			expect(order).toEqual([...order].sort((a, b) => a - b));
		});

		it('labels every group and sorts items by name', () => {
			for (const g of groupsByCat) {
				expect(g.label.length).toBeGreaterThan(0);
				const names = g.items.map((i) => i.name);
				expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'de-CH')));
			}
		});
	});

	describe('byUsageDay', () => {
		const byDay = byUsageDay(list, { zmittag: 'Zmittag', znacht: 'Znacht' });

		it('covers exactly the days that have meals', () => {
			expect(byDay.map((d) => d.dayIndex)).toEqual([0, 1, 2, 3]);
		});

		it('carries the date of each day', () => {
			expect(byDay[0].date).toBe('2026-07-01');
			expect(byDay[3].date).toBe('2026-07-04');
		});

		it('names the meals an ingredient is needed for', () => {
			const needs = byDay[0].needs;
			expect(needs.length).toBeGreaterThan(0);
			const withMeal = needs.find((n) => n.meals.length > 0);
			expect(withMeal!.meals[0]).toMatch(/^(Zmittag|Znacht) – /);
		});

		it('sums only that day, so the total matches the whole list', () => {
			const perDayTotal = byDay
				.flatMap((d) => d.needs)
				.filter((n) => n.name === 'Spaghetti')
				.reduce((n, x) => n + x.amount, 0);
			const listTotal = allItems(list)
				.filter((i) => i.name === 'Spaghetti')
				.reduce((n, i) => n + i.needed, 0);
			expect(perDayTotal).toBeCloseTo(listTotal, 5);
		});

		it('tells you in which run the item is bought', () => {
			for (const day of byDay) {
				for (const need of day.needs) expect(need.runLabel.length).toBeGreaterThan(0);
			}
		});
	});
});

describe('mergeAcrossRuns', () => {
	const item = (name: string, runLabel: string, packs: number) =>
		({
			name,
			unit: 'g' as const,
			category: 'trocken' as const,
			needed: 100,
			packs,
			packLabel: '1 kg',
			purchased: 1000,
			overage: 0,
			usages: [] as ItemUsage[],
			runId: runLabel,
			runLabel,
			key: `${runLabel}|${name}|g`
		}) satisfies PlacedItem;

	it('puts one ingredient on one line and adds up the packs', () => {
		const merged = mergeAcrossRuns([
			item('Kartoffeln', 'Grosseinkauf', 7),
			item('Reis', 'Grosseinkauf', 2),
			item('Kartoffeln', 'Frischeinkauf 1', 7)
		]);
		expect(merged.map((m) => m.name)).toEqual(['Kartoffeln', 'Reis']);
		expect(merged[0].packs).toBe(14);
		expect(merged[0].runs).toEqual(['Grosseinkauf', 'Frischeinkauf 1']);
		expect(merged[1].runs).toEqual(['Grosseinkauf']);
	});

	it('keeps the order the items came in', () => {
		const merged = mergeAcrossRuns([item('B', 'r1', 1), item('A', 'r1', 1)]);
		expect(merged.map((m) => m.name)).toEqual(['B', 'A']);
	});

	it('has nothing to merge in an empty list', () => {
		expect(mergeAcrossRuns([])).toEqual([]);
	});
});
