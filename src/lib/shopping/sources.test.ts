import { describe, expect, it } from 'vitest';
import { sanitizeSources, sourceOf, splitBySource, toggleSource, withSource } from './sources';

describe('sourceOf', () => {
	it('defaults to the shop, so nothing has to be marked', () => {
		expect(sourceOf(new Set(), 'Gemüsebouillon')).toBe('supermarkt');
	});

	it('ignores case and stray spaces, as people type them', () => {
		const s = new Set(['gemüsebouillon']);
		expect(sourceOf(s, '  Gemüsebouillon ')).toBe('materialraum');
	});
});

describe('withSource / toggleSource', () => {
	it('marks and unmarks without touching the original', () => {
		const empty = new Set<string>();
		const marked = withSource(empty, 'Salz', 'materialraum');
		expect(empty.size).toBe(0);
		expect(sourceOf(marked, 'Salz')).toBe('materialraum');
		expect(sourceOf(withSource(marked, 'Salz', 'supermarkt'), 'Salz')).toBe('supermarkt');
	});

	it('toggles back and forth', () => {
		const once = toggleSource(new Set(), 'Mehl');
		expect(sourceOf(once, 'Mehl')).toBe('materialraum');
		expect(sourceOf(toggleSource(once, 'Mehl'), 'Mehl')).toBe('supermarkt');
	});
});

describe('splitBySource', () => {
	const items = [{ name: 'Teigwaren' }, { name: 'Bouillon' }, { name: 'Rüebli' }];

	it('keeps the marked ones rather than dropping them', () => {
		const { buy, fetch } = splitBySource(items, new Set(['bouillon']));
		expect(buy.map((i) => i.name)).toEqual(['Teigwaren', 'Rüebli']);
		expect(fetch.map((i) => i.name)).toEqual(['Bouillon']);
	});

	it('buys everything when nothing is marked', () => {
		const { buy, fetch } = splitBySource(items, new Set());
		expect(buy).toHaveLength(3);
		expect(fetch).toHaveLength(0);
	});
});

describe('sanitizeSources', () => {
	it('survives anything that was in storage', () => {
		expect([...sanitizeSources(['Salz', 42, null, '  ', 'PFEFFER'])]).toEqual(['salz', 'pfeffer']);
		expect(sanitizeSources('nonsense').size).toBe(0);
		expect(sanitizeSources(null).size).toBe(0);
	});
});
