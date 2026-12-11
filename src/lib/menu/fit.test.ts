import { describe, expect, it } from 'vitest';
import { recipeFit, recipeIsBlocked } from './fit';
import { sortRecipesSmart } from './diet';
import { habitConflicts } from '../diet/habits';
import type { Recipe } from '../recipes/types';
import type { AllergyProfile } from '../allergens/types';

function recipe(over: Partial<Recipe> & { id: string }): Recipe {
	return {
		name: over.id,
		slot: 'zmittag',
		ingredients: [],
		steps: [],
		cooking: { kochstellen: 1, brauchtOfen: false, ruestBasisMin: 10, ruestProPortionMin: 1 },
		...over
	};
}

const pasta = recipe({
	id: 'teigwaren-tomatensauce',
	name: 'Teigwaren mit Tomatensauce',
	ingredients: [
		{
			name: 'Teigwaren',
			amountPerPerson: 120,
			unit: 'g',
			dietClass: 'neutral',
			allergens: ['gluten'],
			perishability: 'lagerfaehig'
		},
		{
			name: 'Tomatenpüree',
			amountPerPerson: 80,
			unit: 'g',
			dietClass: 'neutral',
			allergens: [],
			perishability: 'lagerfaehig'
		}
	]
});

const nutCurry = recipe({
	id: 'erdnuss-curry',
	name: 'Erdnuss-Curry',
	ingredients: [
		{
			name: 'Erdnussbutter',
			amountPerPerson: 30,
			unit: 'g',
			dietClass: 'neutral',
			allergens: ['erdnuesse'],
			perishability: 'lagerfaehig'
		}
	]
});

const rice = recipe({
	id: 'reis-gemuese',
	name: 'Reis mit Gemüse',
	ingredients: [
		{
			name: 'Reis',
			amountPerPerson: 90,
			unit: 'g',
			dietClass: 'neutral',
			allergens: [],
			perishability: 'lagerfaehig'
		}
	]
});

const porkStew = recipe({
	id: 'speck-eintopf',
	name: 'Speck-Eintopf',
	vegiVariante: true,
	ingredients: [
		{
			name: 'Speckwürfel',
			amountPerPerson: 50,
			unit: 'g',
			dietClass: 'meat',
			allergens: [],
			perishability: 'frisch_3_tage'
		},
		{
			name: 'Kartoffeln',
			amountPerPerson: 200,
			unit: 'g',
			dietClass: 'neutral',
			allergens: [],
			perishability: 'lagerfaehig'
		}
	]
});

describe('recipeFit', () => {
	it('is a perfect fit when nobody has a profile', () => {
		const fit = recipeFit(nutCurry, []);
		expect(fit.penalty).toBe(0);
		expect(fit.conflicts).toEqual([]);
		expect(fit.blocking).toEqual([]);
	});

	it('finds the allergen, the person and the offending ingredient', () => {
		const profiles: AllergyProfile[] = [
			{ pseudonym: 'TN-07', allergens: ['erdnuesse'], severity: 'allergie' }
		];
		const fit = recipeFit(nutCurry, profiles);
		expect(fit.conflicts).toHaveLength(1);
		expect(fit.conflicts[0].pseudonym).toBe('TN-07');
		expect(fit.conflicts[0].allergens).toEqual(['erdnuesse']);
		expect(fit.conflicts[0].offendingIngredients).toEqual(['Erdnussbutter']);
		expect(fit.penalty).toBe(250);
	});

	it('weights the penalty by severity', () => {
		const mild = recipeFit(pasta, [
			{ pseudonym: 'TN-01', allergens: ['gluten'], severity: 'unvertraeglichkeit' }
		]).penalty;
		const allergy = recipeFit(pasta, [
			{ pseudonym: 'TN-01', allergens: ['gluten'], severity: 'allergie' }
		]).penalty;
		const severe = recipeFit(pasta, [
			{ pseudonym: 'TN-01', allergens: ['gluten'], severity: 'anaphylaxie' }
		]).penalty;
		expect(mild).toBeLessThan(allergy);
		expect(allergy).toBeLessThan(severe);
	});

	it('blocks a dish only for anaphylaxis', () => {
		expect(
			recipeIsBlocked(nutCurry, [
				{ pseudonym: 'TN-07', allergens: ['erdnuesse'], severity: 'allergie' }
			])
		).toBe(false);
		expect(
			recipeIsBlocked(nutCurry, [
				{ pseudonym: 'TN-07', allergens: ['erdnuesse'], severity: 'anaphylaxie' }
			])
		).toBe(true);
		// A dish without the allergen stays fine for the same person.
		expect(
			recipeIsBlocked(rice, [
				{ pseudonym: 'TN-07', allergens: ['erdnuesse'], severity: 'anaphylaxie' }
			])
		).toBe(false);
	});

	it('adds up over several affected people', () => {
		const one = recipeFit(pasta, [
			{ pseudonym: 'TN-01', allergens: ['gluten'], severity: 'allergie' }
		]).penalty;
		const two = recipeFit(pasta, [
			{ pseudonym: 'TN-01', allergens: ['gluten'], severity: 'allergie' },
			{ pseudonym: 'TN-02', allergens: ['gluten'], severity: 'allergie' }
		]).penalty;
		expect(two).toBe(one * 2);
	});

	it('honours dietary habits and names them', () => {
		const fit = recipeFit(porkStew, [
			{
				pseudonym: 'TN-03',
				allergens: [],
				severity: 'unvertraeglichkeit',
				habits: ['kein_schweinefleisch']
			}
		]);
		expect(fit.conflicts).toHaveLength(1);
		expect(fit.conflicts[0].habits).toEqual(['kein_schweinefleisch']);
		expect(fit.conflicts[0].offendingIngredients).toEqual(['Speckwürfel']);
		expect(fit.blocking).toEqual([]); // a habit is never a health blocker
		// Discounted because the dish has a vegetarian variant for the meat part.
		expect(fit.penalty).toBe(20);
	});

	it('ignores habits that say nothing about ingredients', () => {
		const fit = recipeFit(porkStew, [
			{
				pseudonym: 'TN-04',
				allergens: [],
				severity: 'unvertraeglichkeit',
				habits: ['kleine_portion']
			}
		]);
		expect(fit.conflicts).toEqual([]);
		expect(fit.penalty).toBe(0);
	});

	it('does not discount an anaphylaxis conflict just because a vegi variant exists', () => {
		const withVariant = recipe({ ...porkStew, id: 'x', vegiVariante: true });
		withVariant.ingredients = [
			{
				name: 'Speckwürfel',
				amountPerPerson: 50,
				unit: 'g',
				dietClass: 'meat',
				allergens: ['sulfite'],
				perishability: 'frisch_3_tage'
			}
		];
		const fit = recipeFit(withVariant, [
			{ pseudonym: 'TN-05', allergens: ['sulfite'], severity: 'anaphylaxie' }
		]);
		expect(fit.penalty).toBe(1000);
		expect(fit.blocking).toEqual(['TN-05']);
	});
});

describe('sortRecipesSmart with allergies', () => {
	it('ranks a dish nobody reacts to above one that triggers an allergy', () => {
		const sorted = sortRecipesSmart([nutCurry, rice], {
			allergies: [{ pseudonym: 'TN-07', allergens: ['erdnuesse'], severity: 'allergie' }]
		});
		expect(sorted[0].id).toBe('reis-gemuese');
	});

	it('lets an allergy outweigh a season preference', () => {
		// In winter the planner prefers warm dishes; the allergy must still win.
		const sorted = sortRecipesSmart([nutCurry, rice], {
			season: 'winter',
			allergies: [{ pseudonym: 'TN-07', allergens: ['erdnuesse'], severity: 'allergie' }]
		});
		expect(sorted[0].id).toBe('reis-gemuese');
	});

	it('keeps the original preference when no profile is affected', () => {
		const sorted = sortRecipesSmart([nutCurry, rice], {
			allergies: [{ pseudonym: 'TN-08', allergens: ['fische'], severity: 'allergie' }]
		});
		expect(sorted.map((r) => r.id)).toEqual(['erdnuss-curry', 'reis-gemuese']);
	});
});

describe('habitConflicts', () => {
	it('matches Swiss pork names', () => {
		expect(habitConflicts('kein_schweinefleisch', ['Cervelat', 'Rüebli'])).toEqual(['Cervelat']);
		expect(habitConflicts('kein_schweinefleisch', ['Schinkenwürfel'])).toEqual(['Schinkenwürfel']);
	});

	it('returns nothing for a habit without an ingredient pattern', () => {
		expect(habitConflicts('grosse_portion', ['Cervelat'])).toEqual([]);
	});

	it('matches fish and seafood', () => {
		expect(habitConflicts('kein_fisch', ['Thon', 'Crevetten', 'Reis'])).toEqual([
			'Thon',
			'Crevetten'
		]);
	});
});
