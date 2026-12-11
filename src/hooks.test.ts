import { describe, expect, it } from 'vitest';
import { negotiateLocale } from './hooks.server';

describe('negotiateLocale', () => {
	it('defaults to German', () => {
		expect(negotiateLocale(null)).toBe('de');
		expect(negotiateLocale('')).toBe('de');
	});

	it('picks a language the app has', () => {
		expect(negotiateLocale('fr')).toBe('fr');
		expect(negotiateLocale('it')).toBe('it');
	});

	it('matches a regional tag to its base language', () => {
		expect(negotiateLocale('fr-CH')).toBe('fr');
		expect(negotiateLocale('de-CH,de;q=0.9')).toBe('de');
		expect(negotiateLocale('it-IT')).toBe('it');
	});

	it('respects the quality order rather than the written order', () => {
		expect(negotiateLocale('de;q=0.2, fr;q=0.9')).toBe('fr');
		expect(negotiateLocale('it;q=0.3, fr;q=0.4, de;q=0.5')).toBe('de');
	});

	it('skips languages the app does not have', () => {
		expect(negotiateLocale('en-US,en;q=0.9,fr;q=0.8')).toBe('fr');
		expect(negotiateLocale('rm-CH')).toBe('de');
	});

	it('ignores an entry explicitly refused with q=0', () => {
		expect(negotiateLocale('fr;q=0, it;q=0.5')).toBe('it');
	});

	it('survives a malformed header instead of throwing', () => {
		for (const header of [';;;', 'fr;q=abc', ',,', 'fr;;q=', '*']) {
			expect(['de', 'fr', 'it']).toContain(negotiateLocale(header));
		}
	});
});
