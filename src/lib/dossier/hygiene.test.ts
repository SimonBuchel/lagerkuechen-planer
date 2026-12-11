import { describe, expect, it } from 'vitest';
import { buildHygieneSheet, type HygieneContext } from './hygiene';
import type { KitchenEquipment } from '../quantities/types';

const equipment: KitchenEquipment = {
	gasbrenner: 4,
	kesselLiter: [30, 50],
	backofen: true,
	kuehlkapazitaetLiter: 200
};

function ctx(over: Partial<HygieneContext> = {}): HygieneContext {
	return {
		campType: 'haus',
		season: 'sommer',
		heads: 30,
		equipment,
		allergies: [],
		...over
	};
}

function titles(sheet: ReturnType<typeof buildHygieneSheet>): string[] {
	return sheet.sections.flatMap((s) => s.items.map((i) => i.title));
}
function details(sheet: ReturnType<typeof buildHygieneSheet>): string {
	return sheet.sections.flatMap((s) => s.items.map((i) => i.detail)).join(' ');
}

describe('buildHygieneSheet', () => {
	it('always covers the non-negotiable basics', () => {
		const sheet = buildHygieneSheet(ctx());
		const t = titles(sheet);
		expect(t).toContain('Händewaschen');
		expect(t).toContain('Wer krank ist, kocht nicht');
		expect(t).toContain('Kerntemperatur 70 °C');
		expect(t).toContain('Getrennte Schneidbretter');
		expect(t).toContain('Kühlschrank auf 5 °C');
	});

	it('marks the critical rules as critical', () => {
		const sheet = buildHygieneSheet(ctx());
		const critical = sheet.sections
			.flatMap((s) => s.items)
			.filter((i) => i.critical)
			.map((i) => i.title);
		expect(critical).toContain('Händewaschen');
		expect(critical).toContain('Kerntemperatur 70 °C');
	});

	it('adds tent-camp rules only for a tent camp', () => {
		const tent = titles(buildHygieneSheet(ctx({ campType: 'zelt' })));
		const house = titles(buildHygieneSheet(ctx({ campType: 'haus' })));
		expect(tent).toContain('Kühlen ohne Strom');
		expect(tent).toContain('Bach ist kein Kühlschrank');
		expect(tent).toContain('Handwaschstelle einrichten');
		expect(house).not.toContain('Kühlen ohne Strom');
		expect(house).not.toContain('Bach ist kein Kühlschrank');
	});

	it('tightens the cooling rule in summer and relaxes it otherwise', () => {
		expect(details(buildHygieneSheet(ctx({ season: 'sommer' })))).toContain('maximal 1 Stunde');
		expect(details(buildHygieneSheet(ctx({ season: 'herbst' })))).toContain('Maximal 2 Stunden');
	});

	it('adds the winter frost rule only in winter', () => {
		expect(titles(buildHygieneSheet(ctx({ season: 'winter' })))).toContain('Frost statt Kühlung');
		expect(titles(buildHygieneSheet(ctx({ season: 'sommer' })))).not.toContain(
			'Frost statt Kühlung'
		);
	});

	it('explains reheating without an oven only when there is none', () => {
		const noOven = ctx({ equipment: { ...equipment, backofen: false } });
		expect(titles(buildHygieneSheet(noOven))).toContain('Aufwärmen ohne Ofen');
		expect(titles(buildHygieneSheet(ctx()))).not.toContain('Aufwärmen ohne Ofen');
	});

	it('names each anaphylaxis case with its trigger', () => {
		const sheet = buildHygieneSheet(
			ctx({
				allergies: [
					{ pseudonym: 'TN-07', allergens: ['erdnuesse'], severity: 'anaphylaxie' },
					{ pseudonym: 'TN-11', allergens: ['milch'], severity: 'allergie' }
				]
			})
		);
		const t = titles(sheet);
		expect(t).toContain('TN-07: Anaphylaxie');
		expect(t).not.toContain('TN-11: Anaphylaxie'); // not an anaphylaxis case
		expect(details(sheet)).toContain('Erdnüsse');
		expect(t).toContain('Allergieportionen zuerst');
	});

	it('adds no allergy section when nobody has a profile', () => {
		expect(titles(buildHygieneSheet(ctx()))).not.toContain('Allergieportionen zuerst');
	});

	it('warns when the fridge is too small for the group', () => {
		const sheet = buildHygieneSheet(
			ctx({ heads: 60, equipment: { ...equipment, kuehlkapazitaetLiter: 100 } })
		);
		expect(sheet.warnings.join(' ')).toContain('Kühlkapazität');
	});

	it('warns when a single fresh run exceeds the cool storage', () => {
		const sheet = buildHygieneSheet(ctx({ peakFreshLiters: 400 }));
		expect(sheet.warnings.join(' ')).toContain('Einkauf aufteilen');
	});

	it('warns about one cooking station with allergies present', () => {
		const sheet = buildHygieneSheet(
			ctx({
				equipment: { ...equipment, gasbrenner: 1 },
				allergies: [{ pseudonym: 'TN-02', allergens: ['soja'], severity: 'allergie' }]
			})
		);
		expect(sheet.warnings.join(' ')).toContain('Kochstelle');
	});

	it('stays quiet when the camp is well equipped', () => {
		const sheet = buildHygieneSheet(
			ctx({ heads: 20, equipment: { ...equipment, kuehlkapazitaetLiter: 300 } })
		);
		expect(sheet.warnings).toEqual([]);
	});

	it('scales the washing stations with the head count', () => {
		expect(titles(buildHygieneSheet(ctx({ heads: 60 })))).toContain('Zweite Waschstelle');
		expect(titles(buildHygieneSheet(ctx({ heads: 20 })))).not.toContain('Zweite Waschstelle');
	});
});
