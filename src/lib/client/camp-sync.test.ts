import { describe, expect, it } from 'vitest';
import { campDates, restore } from './camp-sync';
import { session } from '$lib/stores/session.svelte';
import type { ParsedProgram } from '$lib/parser/types';

function program(dates: (string | null)[]): ParsedProgram {
	return {
		camp: null,
		periods: [],
		days: dates.map((date, index) => ({ index, header: '', date, blocks: [] })),
		timeAxis: {},
		legend: [],
		warnings: []
	} as unknown as ParsedProgram;
}

describe('campDates', () => {
	it('spans the first and last dated day', () => {
		expect(campDates(program(['2026-07-11', '2026-07-12', '2026-07-25']))).toEqual({
			startDate: '2026-07-11',
			endDate: '2026-07-25'
		});
	});

	it('does not assume the days are in order', () => {
		expect(campDates(program(['2026-07-25', '2026-07-11']))).toEqual({
			startDate: '2026-07-11',
			endDate: '2026-07-25'
		});
	});

	it('ignores days the parser could not date', () => {
		expect(campDates(program([null, '2026-07-12', null, '2026-07-14']))).toEqual({
			startDate: '2026-07-12',
			endDate: '2026-07-14'
		});
	});

	it('falls back to a span of the right length when no day has a date', () => {
		// A Picasso export often has "Mo 11.07." with no year at all.
		const result = campDates(program([null, null, null]));
		const spanDays =
			(Date.parse(`${result.endDate}T00:00:00Z`) - Date.parse(`${result.startDate}T00:00:00Z`)) /
			86_400_000;
		expect(spanDays).toBe(2);
	});

	it('gives a single day a start that equals its end', () => {
		const result = campDates(program([null]));
		expect(result.startDate).toBe(result.endDate);
	});

	it('handles no programme at all without throwing', () => {
		const result = campDates(null);
		expect(result.startDate).toBe(result.endDate);
		expect(result.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
	});

	it('rejects a date that is not the plain ISO form', () => {
		const result = campDates(program(['11.07.2026', '2026-07-12']));
		expect(result.startDate).toBe('2026-07-12');
	});
});

describe('restore', () => {
	it('writes the context into the existing object rather than over it', () => {
		// Pages hold `const ctx = session.context` and edit through it. If a
		// restore swapped the object, an open page would keep editing an
		// orphan — visibly changing on screen and saved nowhere.
		const before = session.context;
		restore({ context: { budgetPerPersonDay: 14 } }, { id: 'c1', name: 'Sola' });
		expect(session.context).toBe(before);
		expect(session.context.budgetPerPersonDay).toBe(14);
	});

	it('carries the camp identity, place included', () => {
		restore({}, { id: 'c2', name: 'Pfila', place: 'Flims' });
		expect([session.campId, session.campName, session.campPlace]).toEqual(['c2', 'Pfila', 'Flims']);
	});
});
