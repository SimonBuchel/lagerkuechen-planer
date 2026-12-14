import { describe, expect, it } from 'vitest';
import { defaultCampName } from './autosave.svelte';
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

describe('defaultCampName', () => {
	it('names a camp after the day it starts', () => {
		expect(defaultCampName(program(['2026-07-11', '2026-07-25']))).toBe('Lager vom 11.07.2026');
	});

	it('still produces a name for a programme without dates', () => {
		// A Picasso export often has no year. The name falls back to today
		// rather than to nothing — an unnamed camp cannot be saved at all.
		expect(defaultCampName(program([null, null]))).toMatch(/^Lager vom \d{2}\.\d{2}\.\d{4}$/);
	});

	it('survives having no programme', () => {
		expect(defaultCampName(null)).toMatch(/^Lager vom \d{2}\.\d{2}\.\d{4}$/);
	});
});
