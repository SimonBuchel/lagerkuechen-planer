import { describe, expect, it } from 'vitest';
import { clockOf, slotForDrop } from './calendar';
import type { MealSlot } from '$lib/rules/types';

const none = new Set<MealSlot>();

describe('slotForDrop', () => {
	it('lets a meal keep its kind wherever it is dropped', () => {
		expect(slotForDrop(none, 10 * 60, 'zmittag')).toBe('zmittag');
		expect(slotForDrop(none, 22 * 60, 'zmorge')).toBe('zmorge');
	});

	it('takes the nearest free kind when its own is occupied', () => {
		const taken = new Set<MealSlot>(['zmittag']);
		expect(slotForDrop(taken, 12 * 60 + 30, 'zmittag')).toBe('zvieri');
	});

	it('goes by the hour when nothing is being dragged', () => {
		expect(slotForDrop(none, 7 * 60 + 45, null)).toBe('zmorge');
		expect(slotForDrop(none, 18 * 60 + 45, null)).toBe('znacht');
	});

	it('skips the kinds the day already has', () => {
		const taken = new Set<MealSlot>(['zmorge', 'zmittag', 'znacht']);
		expect(slotForDrop(taken, 7 * 60 + 30, null)).toBe('zvieri');
	});

	it('swaps with what is there when the day is full', () => {
		const taken = new Set<MealSlot>([
			'zmorge',
			'zmittag',
			'zvieri',
			'znacht',
			'dessert',
			'snack',
			'mitternachtssnack'
		]);
		expect(slotForDrop(taken, 12 * 60, 'zmorge')).toBe('zmorge');
		expect(slotForDrop(taken, 12 * 60, null)).toBe('zmittag');
	});
});

describe('clockOf', () => {
	it('writes a minute of the day as HH:MM', () => {
		expect(clockOf(0)).toBe('00:00');
		expect(clockOf(9 * 60 + 15)).toBe('09:15');
		expect(clockOf(23 * 60 + 59)).toBe('23:59');
	});

	it('stays inside the day', () => {
		expect(clockOf(-30)).toBe('00:00');
		expect(clockOf(25 * 60)).toBe('23:59');
	});
});
