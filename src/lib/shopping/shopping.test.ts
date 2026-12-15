import { describe, expect, it } from 'vitest';
import type { MenuPlan } from '../menu/plan';
import type { DietComposition, PersonGroup } from '../quantities/types';
import { buildShoppingList, type ShoppingContext } from './aggregate';
import { categorizeIngredient } from './categorize';
import { choosePack, packageFor } from './packaging';

describe('categorizeIngredient', () => {
	it('sorts ingredients into store categories', () => {
		expect(categorizeIngredient('Hackfleisch')).toBe('fleisch');
		expect(categorizeIngredient('Reibkäse')).toBe('kuehlung');
		expect(categorizeIngredient('Saisongemüse')).toBe('fruechte-gemuese');
		expect(categorizeIngredient('Brot')).toBe('brot');
		expect(categorizeIngredient('Glace')).toBe('tiefkuehl');
		expect(categorizeIngredient('Spaghetti')).toBe('trocken');
	});
});

describe('packageFor', () => {
	it('takes the shop pack for a small need and the sack for a big one', () => {
		expect(packageFor('Spaghetti', 'g', 1400)).toMatchObject({
			size: { amount: 500 },
			packs: 3
		});
		expect(packageFor('Spaghetti', 'g', 14000)).toMatchObject({
			size: { amount: 5000 },
			packs: 3
		});
	});

	it('does not buy a kilo of bouillon for 70 grams of it', () => {
		const little = packageFor('Gemüsebouillon', 'g', 70);
		expect(little.size.amount).toBe(250);
		expect(little.packs).toBe(1);
		// And a camp that really does need a kilo gets the catering tin.
		expect(packageFor('Gemüsebouillon', 'g', 2400)).toMatchObject({
			size: { amount: 1000 },
			packs: 3
		});
	});

	it('packs eggs by the carton that fits', () => {
		// Forty-eight eggs are two big cartons, not five small ones.
		expect(packageFor('Eier', 'stk', 48)).toMatchObject({ size: { amount: 30 }, packs: 2 });
		expect(packageFor('Eier', 'stk', 12)).toMatchObject({ size: { amount: 10 }, packs: 2 });
	});

	it('falls back to shop sizes for unknown items', () => {
		expect(packageFor('Zauberpulver', 'g', 400)).toMatchObject({
			size: { amount: 500 },
			packs: 1
		});
	});
});

describe('choosePack', () => {
	const ladder = [
		{ label: 'klein', amount: 250, unit: 'g' as const },
		{ label: 'gross', amount: 1000, unit: 'g' as const }
	];

	it('takes the big pack when it is nearly full', () => {
		expect(choosePack(900, ladder)).toMatchObject({ size: { amount: 1000 }, packs: 1 });
	});

	it('takes the small one rather than overshoot by a lot', () => {
		expect(choosePack(300, ladder)).toMatchObject({ size: { amount: 250 }, packs: 2 });
	});

	it('takes the smallest when even that is too much', () => {
		expect(choosePack(10, ladder)).toMatchObject({ size: { amount: 250 }, packs: 1 });
	});

	it('does not care how the ladder was ordered', () => {
		expect(choosePack(900, [...ladder].reverse())).toMatchObject({ size: { amount: 1000 } });
	});
});

const groups: PersonGroup[] = [{ role: 'teilnehmende', ageBand: '11-14', count: 30 }];
const noDiet: DietComposition = {
	vegetarisch: 0,
	vegan: 0,
	halal: 0,
	koscher: 0
};

function planWithLunch(recipeId: string, days: number): MenuPlan {
	return {
		days: Array.from({ length: days }, () => ({
			date: null,
			slots: {
				zmorge: null,
				zmittag: recipeId,
				zvieri: null,
				znacht: null,
				dessert: null,
				snack: null,
				mitternachtssnack: null
			}
		}))
	};
}

describe('buildShoppingList', () => {
	const ctx: ShoppingContext = {
		groups,
		diet: noDiet,
		activity: 'normal',
		equipment: { gasbrenner: 4, kesselLiter: [50], backofen: true, kuehlkapazitaetLiter: 200 }
	};
	const list = buildShoppingList(planWithLunch('spaghetti-bolognese', 4), ctx);

	it('puts storable staples in the pre-camp run', () => {
		const vor = list.runs.find((r) => r.id === 'vor');
		expect(vor?.label).toContain('vor dem Lager');
		const trocken = vor?.byCategory.find((c) => c.category === 'trocken');
		expect(trocken?.items.some((i) => i.name === 'Spaghetti')).toBe(true);
	});

	it('schedules fresh meat into fresh runs', () => {
		const freshRuns = list.runs.filter((r) => r.id.startsWith('frisch'));
		expect(freshRuns.length).toBeGreaterThan(0);
		const hasMeat = freshRuns.some((r) =>
			r.byCategory.some(
				(c) => c.category === 'fleisch' && c.items.some((i) => i.name === 'Hackfleisch')
			)
		);
		expect(hasMeat).toBe(true);
	});

	it('rounds up to whole packages with visible overage', () => {
		const vor = list.runs.find((r) => r.id === 'vor')!;
		const pasta = vor.byCategory.flatMap((c) => c.items).find((i) => i.name === 'Spaghetti')!;
		expect(pasta.packs).toBeGreaterThanOrEqual(1);
		expect(pasta.purchased).toBeGreaterThanOrEqual(pasta.needed);
		expect(pasta.overage).toBeGreaterThanOrEqual(0);
	});

	it('warns when a fresh run exceeds the fridge capacity', () => {
		const tight: ShoppingContext = {
			...ctx,
			equipment: { ...ctx.equipment, kuehlkapazitaetLiter: 1 }
		};
		const l = buildShoppingList(planWithLunch('spaghetti-bolognese', 4), tight);
		expect(l.runs.some((r) => r.fridgeWarning)).toBe(true);
	});
});
