import { describe, expect, it } from 'vitest';
import { formatMealTime, mealTimeFor, minutesOfDay, suggestedStart } from './times';
import type { ParsedBlock, ParsedDay } from '../parser/types';

function block(partial: Partial<ParsedBlock>): ParsedBlock {
	return {
		category: 'ES',
		start: null,
		end: null,
		title: '',
		responsible: null,
		...partial
	} as ParsedBlock;
}

function day(blocks: ParsedBlock[]): ParsedDay {
	return { index: 0, header: 'Mo 01.07.2026', date: '2026-07-01', blocks } as ParsedDay;
}

const STANDARD = day([
	block({ title: 'Zmorge', start: '07:30', end: '08:15' }),
	block({ title: 'Zmittag', start: '12:00', end: '13:00' }),
	block({ title: 'Znacht', start: '18:30', end: '19:30' }),
	block({ category: 'LP', title: 'Geländespiel', start: '14:00', end: '17:00' })
]);

describe('minutesOfDay', () => {
	it('parses a time', () => {
		expect(minutesOfDay('00:00')).toBe(0);
		expect(minutesOfDay('07:30')).toBe(450);
		expect(minutesOfDay('23:59')).toBe(1439);
	});

	it('rejects anything else', () => {
		for (const bad of [null, '', '7:5', '24:00', '12:60', 'abends', '12-00']) {
			expect(minutesOfDay(bad)).toBeNull();
		}
	});
});

describe('mealTimeFor', () => {
	it('finds a meal by its title', () => {
		expect(mealTimeFor(STANDARD, 'znacht')).toEqual({ start: '18:30', end: '19:30' });
		expect(mealTimeFor(STANDARD, 'zmorge')).toEqual({ start: '07:30', end: '08:15' });
	});

	it('ignores blocks that are not meals', () => {
		const withTrap = day([
			block({ category: 'LP', title: 'Zmittag vorbereiten', start: '10:00', end: '11:00' }),
			block({ title: 'Zmittag', start: '12:00', end: '13:00' })
		]);
		expect(mealTimeFor(withTrap, 'zmittag')).toEqual({ start: '12:00', end: '13:00' });
	});

	it('matches the standard German names too', () => {
		const german = day([
			block({ title: 'Frühstück', start: '08:00', end: '08:45' }),
			block({ title: 'Abendessen', start: '19:00', end: '20:00' })
		]);
		expect(mealTimeFor(german, 'zmorge')).toEqual({ start: '08:00', end: '08:45' });
		expect(mealTimeFor(german, 'znacht')).toEqual({ start: '19:00', end: '20:00' });
	});

	it('falls back to the time of day when the title says nothing', () => {
		const vague = day([
			block({ title: 'Essen', start: '07:45', end: '08:30' }),
			block({ title: 'Essen', start: '12:15', end: '13:00' }),
			block({ title: 'Essen', start: '18:00', end: '19:00' })
		]);
		expect(mealTimeFor(vague, 'zmorge')?.start).toBe('07:45');
		expect(mealTimeFor(vague, 'zmittag')?.start).toBe('12:15');
		expect(mealTimeFor(vague, 'znacht')?.start).toBe('18:00');
	});

	it('prefers the title over the window when they disagree', () => {
		// A late breakfast on a lie-in day still falls in the Zmittag window.
		const lateStart = day([block({ title: 'Zmorge', start: '11:30', end: '12:15' })]);
		expect(mealTimeFor(lateStart, 'zmorge')?.start).toBe('11:30');
	});

	it('returns null for a meal the camp does not schedule', () => {
		expect(mealTimeFor(STANDARD, 'zvieri')).toBeNull();
		expect(mealTimeFor(STANDARD, 'mitternachtssnack')).toBeNull();
	});

	it('returns null for a missing day instead of throwing', () => {
		expect(mealTimeFor(undefined, 'znacht')).toBeNull();
	});

	it('copes with a day that has no blocks at all', () => {
		expect(mealTimeFor(day([]), 'znacht')).toBeNull();
	});

	it('copes with blocks that carry no time', () => {
		const untimed = day([block({ title: 'Znacht' })]);
		expect(mealTimeFor(untimed, 'znacht')).toEqual({ start: null, end: null });
	});

	it('does not reorder the caller’s array', () => {
		const blocks = [
			block({ title: 'Znacht', start: '18:30' }),
			block({ title: 'Zmorge', start: '07:30' })
		];
		const subject = day(blocks);
		mealTimeFor(subject, 'zmorge');
		expect(subject.blocks[0].title).toBe('Znacht');
	});
});

describe('formatMealTime', () => {
	it('formats a range', () => {
		expect(formatMealTime({ start: '18:30', end: '19:30' })).toBe('18:30 – 19:30');
	});

	it('formats a start without an end', () => {
		expect(formatMealTime({ start: '18:30', end: null })).toBe('18:30');
	});

	it('returns null when there is nothing to show', () => {
		expect(formatMealTime(null)).toBeNull();
		expect(formatMealTime({ start: null, end: null })).toBeNull();
	});
});

describe('suggestedStart', () => {
	it('counts back from the serving time by the prep plus a buffer', () => {
		// 12:00 − 45 min prep − 15 min buffer.
		expect(suggestedStart('12:00', 45)).toBe('11:00');
		expect(suggestedStart('07:30', 24)).toBe('06:51');
	});

	it('takes a buffer of its own when one is given', () => {
		expect(suggestedStart('12:00', 30, 0)).toBe('11:30');
	});

	it('clamps at midnight rather than wrapping into the day before', () => {
		// A breakfast needing nine hours is a broken recipe; 23:30 yesterday
		// would hide that instead of showing it.
		expect(suggestedStart('07:00', 540)).toBe('00:00');
	});

	it('has nothing to say without a serving time', () => {
		expect(suggestedStart(null, 30)).toBeNull();
		expect(suggestedStart('Mittag', 30)).toBeNull();
		expect(suggestedStart('25:00', 30)).toBeNull();
	});
});
