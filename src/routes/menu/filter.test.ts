import { describe, expect, it } from 'vitest';
import { EMPTY_FILTER, filterIsEmpty, matchesFilter, type MenuFilter } from './filter';
import { defaultMeta, type MealMeta } from '$lib/menu/meta';

function meta(partial: Partial<MealMeta> = {}): MealMeta {
	return { ...defaultMeta(), ...partial };
}

describe('filterIsEmpty', () => {
	it('is true only when nothing is set', () => {
		expect(filterIsEmpty(EMPTY_FILTER)).toBe(true);
		expect(filterIsEmpty({ ...EMPTY_FILTER, status: 'offen' })).toBe(false);
		expect(filterIsEmpty({ ...EMPTY_FILTER, cook: 'abc' })).toBe(false);
	});
});

describe('matchesFilter', () => {
	it('lets everything through when nothing is set', () => {
		expect(matchesFilter(EMPTY_FILTER, meta(), 'normal')).toBe(true);
	});

	it('keeps only the meals a cook is on', () => {
		const filter: MenuFilter = { ...EMPTY_FILTER, cook: 'ann' };
		expect(matchesFilter(filter, meta({ cooks: ['ann', 'bea'] }), 'normal')).toBe(true);
		expect(matchesFilter(filter, meta({ cooks: ['bea'] }), 'normal')).toBe(false);
		expect(matchesFilter(filter, meta(), 'normal')).toBe(false);
	});

	it('keeps only one status', () => {
		const filter: MenuFilter = { ...EMPTY_FILTER, status: 'eingekauft' };
		expect(matchesFilter(filter, meta({ status: 'eingekauft' }), 'normal')).toBe(true);
		expect(matchesFilter(filter, meta({ status: 'offen' }), 'normal')).toBe(false);
	});

	it('filters on the colour the meal actually shows, not the stored one', () => {
		const filter: MenuFilter = { ...EMPTY_FILTER, tag: 'vegan' };
		// Nothing stored, but the recipe is vegan: it counts.
		expect(matchesFilter(filter, meta(), 'vegan')).toBe(true);
		expect(matchesFilter(filter, meta({ tag: 'vegan' }), 'normal')).toBe(false);
	});

	it('combines: every set field has to agree', () => {
		const filter: MenuFilter = { cook: 'ann', status: 'offen', tag: 'vegi' };
		expect(matchesFilter(filter, meta({ cooks: ['ann'], status: 'offen' }), 'vegi')).toBe(true);
		expect(matchesFilter(filter, meta({ cooks: ['ann'], status: 'offen' }), 'vegan')).toBe(false);
		expect(matchesFilter(filter, meta({ cooks: ['bea'], status: 'offen' }), 'vegi')).toBe(false);
	});
});
