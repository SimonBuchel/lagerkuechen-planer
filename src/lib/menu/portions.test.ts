import { describe, expect, it } from 'vitest';
import { groupsForMeal } from './portions';
import { totalHeadcount } from '../quantities/scale';
import type { PersonGroup } from '../quantities/types';

const CAMP: PersonGroup[] = [
	{ role: 'teilnehmende', ageBand: '11-14', count: 30 },
	{ role: 'leitende', ageBand: '18+', count: 10 }
];

describe('groupsForMeal', () => {
	it('leaves the camp alone when no head count is set', () => {
		expect(groupsForMeal(CAMP, null)).toBe(CAMP);
	});

	it('leaves the camp alone when the override is the camp', () => {
		expect(groupsForMeal(CAMP, 40)).toBe(CAMP);
	});

	it('thins every group to the override, in the same proportions', () => {
		const half = groupsForMeal(CAMP, 20);
		expect(totalHeadcount(half)).toBeCloseTo(20);
		expect(half[0].count).toBeCloseTo(15);
		expect(half[1].count).toBeCloseTo(5);
	});

	it('keeps the roles, which is what the weighting runs on', () => {
		expect(groupsForMeal(CAMP, 8).map((g) => g.role)).toEqual(['teilnehmende', 'leitende']);
	});

	it('refuses a nonsensical override rather than producing nothing', () => {
		expect(groupsForMeal(CAMP, 0)).toBe(CAMP);
		expect(groupsForMeal(CAMP, -5)).toBe(CAMP);
		expect(groupsForMeal([], 10)).toEqual([]);
	});
});
