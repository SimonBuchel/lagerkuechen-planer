import { describe, expect, it } from 'vitest';
import { sanitizeCampContext } from './context-schema';
import { defaultCampContext } from './session.svelte';

const fallback = defaultCampContext();

describe('sanitizeCampContext', () => {
	it('keeps a valid context unchanged', () => {
		expect(sanitizeCampContext(structuredClone(fallback), fallback)).toEqual(fallback);
	});

	it('falls back for anything that is not an object', () => {
		for (const bad of [null, undefined, 'x', 42, []]) {
			expect(sanitizeCampContext(bad, fallback)).toEqual(fallback);
		}
	});

	it('repairs a partial object field by field', () => {
		const result = sanitizeCampContext({ season: 'winter' }, fallback);
		expect(result.season).toBe('winter');
		expect(result.groups).toEqual(fallback.groups);
		expect(result.budgetPerPersonDay).toBe(fallback.budgetPerPersonDay);
	});

	it('rejects unknown enum values', () => {
		const result = sanitizeCampContext(
			{ season: 'monsun', campType: 'iglu', activity: 'turbo' },
			fallback
		);
		expect(result.season).toBe(fallback.season);
		expect(result.campType).toBe(fallback.campType);
		expect(result.activity).toBe(fallback.activity);
	});

	describe('numbers', () => {
		it('replaces NaN and non-numeric input', () => {
			const result = sanitizeCampContext(
				{ budgetPerPersonDay: 'zwölf', equipment: { gasbrenner: NaN } },
				fallback
			);
			expect(result.budgetPerPersonDay).toBe(fallback.budgetPerPersonDay);
			expect(result.equipment.gasbrenner).toBe(fallback.equipment.gasbrenner);
		});

		it('clamps negatives to zero', () => {
			const result = sanitizeCampContext(
				{ budgetPerPersonDay: -5, diet: { vegetarisch: -3, vegan: 0, halal: 0, koscher: 0 } },
				fallback
			);
			expect(result.budgetPerPersonDay).toBe(0);
			expect(result.diet.vegetarisch).toBe(0);
		});

		it('caps absurd values so a typo cannot freeze the app', () => {
			const result = sanitizeCampContext(
				{
					groups: [{ role: 'teilnehmende', ageBand: '11-14', count: 1e9 }],
					budgetPerPersonDay: 1e9
				},
				fallback
			);
			expect(result.groups[0].count).toBeLessThanOrEqual(2000);
			expect(result.budgetPerPersonDay).toBeLessThanOrEqual(1000);
		});

		it('rejects Infinity', () => {
			const result = sanitizeCampContext({ budgetPerPersonDay: Infinity }, fallback);
			expect(Number.isFinite(result.budgetPerPersonDay)).toBe(true);
		});

		it('rounds fractional head counts', () => {
			const result = sanitizeCampContext(
				{ groups: [{ role: 'leitende', ageBand: '18+', count: 3.7 }] },
				fallback
			);
			expect(result.groups[0].count).toBe(4);
		});
	});

	describe('groups', () => {
		it('drops entries that are not objects and keeps the rest', () => {
			const result = sanitizeCampContext(
				{ groups: ['nope', null, { role: 'leitende', ageBand: '18+', count: 2 }] },
				fallback
			);
			expect(result.groups).toEqual([{ role: 'leitende', ageBand: '18+', count: 2 }]);
		});

		it('falls back when no group survives', () => {
			expect(sanitizeCampContext({ groups: ['nope'] }, fallback).groups).toEqual(fallback.groups);
			expect(sanitizeCampContext({ groups: 'nope' }, fallback).groups).toEqual(fallback.groups);
		});

		it('repairs unknown roles and age bands', () => {
			const result = sanitizeCampContext(
				{ groups: [{ role: 'hund', ageBand: '99+', count: 5 }] },
				fallback
			);
			expect(result.groups[0]).toEqual({ role: 'teilnehmende', ageBand: '11-14', count: 5 });
		});
	});

	describe('equipment', () => {
		it('drops kettles that are zero, negative or not numbers', () => {
			const result = sanitizeCampContext(
				{ equipment: { kesselLiter: [30, 0, -5, 'gross', 50] } },
				fallback
			);
			expect(result.equipment.kesselLiter).toEqual([30, 50]);
		});

		it('keeps a boolean oven flag only', () => {
			expect(
				sanitizeCampContext({ equipment: { backofen: 'ja' } }, fallback).equipment.backofen
			).toBe(fallback.equipment.backofen);
			expect(
				sanitizeCampContext({ equipment: { backofen: true } }, fallback).equipment.backofen
			).toBe(true);
		});
	});

	describe('allergy profiles', () => {
		it('keeps a valid profile', () => {
			const result = sanitizeCampContext(
				{
					allergies: [
						{
							pseudonym: 'TN-07',
							allergens: ['erdnuesse'],
							severity: 'anaphylaxie',
							habits: ['kein_fisch']
						}
					]
				},
				fallback
			);
			expect(result.allergies).toEqual([
				{
					pseudonym: 'TN-07',
					allergens: ['erdnuesse'],
					severity: 'anaphylaxie',
					habits: ['kein_fisch']
				}
			]);
		});

		it('strips unknown allergens but keeps the known ones', () => {
			const result = sanitizeCampContext(
				{ allergies: [{ pseudonym: 'TN-01', allergens: ['erdnuesse', 'kryptonit'] }] },
				fallback
			);
			expect(result.allergies[0].allergens).toEqual(['erdnuesse']);
		});

		it('de-duplicates allergens and habits', () => {
			const result = sanitizeCampContext(
				{ allergies: [{ pseudonym: 'TN-01', allergens: ['milch', 'milch'] }] },
				fallback
			);
			expect(result.allergies[0].allergens).toEqual(['milch']);
		});

		it('defaults an unknown severity to a safe value', () => {
			const result = sanitizeCampContext(
				{ allergies: [{ pseudonym: 'TN-01', allergens: ['milch'], severity: 'egal' }] },
				fallback
			);
			expect(result.allergies[0].severity).toBe('allergie');
		});

		it('drops profiles without a pseudonym or without any content', () => {
			const result = sanitizeCampContext(
				{
					allergies: [
						{ pseudonym: '', allergens: ['milch'] },
						{ pseudonym: 'TN-02', allergens: [], habits: [] },
						{ pseudonym: 'TN-03', allergens: ['soja'] }
					]
				},
				fallback
			);
			expect(result.allergies.map((a) => a.pseudonym)).toEqual(['TN-03']);
		});

		it('caps the pseudonym length', () => {
			const result = sanitizeCampContext(
				{ allergies: [{ pseudonym: 'T'.repeat(500), allergens: ['milch'] }] },
				fallback
			);
			expect(result.allergies[0].pseudonym.length).toBeLessThanOrEqual(40);
		});

		it('ignores allergies that are not an array', () => {
			expect(sanitizeCampContext({ allergies: 'TN-07' }, fallback).allergies).toEqual([]);
		});
	});

	it('never returns a context the quantity engine cannot use', () => {
		const hostile = {
			groups: [{ role: {}, ageBand: [], count: '∞' }],
			diet: 'none',
			equipment: { kesselLiter: 'gross', gasbrenner: [] },
			allergies: [{}],
			budgetPerPersonDay: {},
			season: 42,
			campType: null
		};
		const result = sanitizeCampContext(hostile, fallback);
		expect(result.groups.every((g) => Number.isFinite(g.count))).toBe(true);
		expect(Number.isFinite(result.budgetPerPersonDay)).toBe(true);
		expect(Array.isArray(result.equipment.kesselLiter)).toBe(true);
		expect(Array.isArray(result.allergies)).toBe(true);
	});
});
