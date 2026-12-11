/**
 * The camp-specific hygiene sheet (Kapitel 7.4).
 *
 * This is deliberately **derived**, not a static text block: a tent camp
 * without power, a summer camp, a low fridge capacity and an anaphylaxis case in
 * the group each change what the kitchen crew has to watch out for. Rules that
 * do not apply to this camp are left out, so the printed sheet stays short
 * enough that people actually read it.
 *
 * The content follows standard Swiss food-hygiene practice for communal
 * catering (cooling chain, core temperatures, cross-contamination, exclusion of
 * ill kitchen staff). It is guidance for the kitchen crew, not a legal
 * certification — responsibility stays with the camp leadership.
 */

import type { AllergyProfile } from '../allergens/types';
import { allergenLabel } from '../allergens/data';
import type { CampType, Season } from '../menu/diet';
import type { KitchenEquipment } from '../quantities/types';

export interface HygieneItem {
	title: string;
	detail: string;
	/** Why this item appears for *this* camp. Printed in small type. */
	because?: string;
	/** Rendered as a hard, highlighted rule. */
	critical?: boolean;
}

export interface HygieneSection {
	title: string;
	items: HygieneItem[];
}

export interface HygieneSheet {
	sections: HygieneSection[];
	/** Things to fix before the camp starts, not just to watch during it. */
	warnings: string[];
}

export interface HygieneContext {
	campType: CampType;
	season: Season;
	/** Total head count, including the kitchen crew. */
	heads: number;
	equipment: KitchenEquipment;
	allergies: AllergyProfile[];
	/** Largest fresh volume a single shopping run brings in, in litres. */
	peakFreshLiters?: number;
}

/** Litres of cool storage a camp should have per person as a rule of thumb. */
const FRIDGE_LITERS_PER_HEAD = 4;

/** Above this head count a single washing-up station is not enough. */
const LARGE_CAMP_HEADS = 40;

export function buildHygieneSheet(ctx: HygieneContext): HygieneSheet {
	const tent = ctx.campType === 'zelt';
	const warm = ctx.season === 'sommer';
	const cold = ctx.season === 'winter';
	const large = ctx.heads >= LARGE_CAMP_HEADS;
	const severe = ctx.allergies.filter((a) => a.severity === 'anaphylaxie');
	const warnings: string[] = [];

	// ---- Personal hygiene ---------------------------------------------------
	const personal: HygieneItem[] = [
		{
			title: 'Händewaschen',
			detail:
				'Vor dem Kochen, nach jeder Pause, nach dem WC, nach dem Berühren von rohem Fleisch, Fisch oder Ei: 20 Sekunden mit Seife, dann abtrocknen.',
			critical: true
		},
		{
			title: 'Wer krank ist, kocht nicht',
			detail:
				'Bei Erbrechen, Durchfall, Fieber oder eitrigen Wunden gilt Küchenverbot – und zwar bis 48 Stunden nach dem letzten Symptom. Ohne Ausnahme, auch wenn das Küchenteam dünn besetzt ist.',
			critical: true
		},
		{
			title: 'Schnittwunden abdecken',
			detail: 'Wasserfestes Pflaster und darüber einen Einweghandschuh.'
		},
		{
			title: 'Haare und Schmuck',
			detail: 'Lange Haare zusammenbinden, Ringe und Armbanduhren ablegen.'
		}
	];
	if (tent) {
		personal.push({
			title: 'Handwaschstelle einrichten',
			detail:
				'Fester Platz mit Wasserkanister, Seife und Einwegtüchern direkt bei der Küche – nicht beim Geschirrspülplatz.',
			because: 'Zeltlager: es gibt kein Lavabo in der Küche.'
		});
	}
	if (large) {
		personal.push({
			title: 'Zweite Waschstelle',
			detail: `Bei ${ctx.heads} Personen reicht eine Stelle nicht – eine zweite für das Küchenteam separat.`,
			because: `Grosses Lager (ab ${LARGE_CAMP_HEADS} Personen).`
		});
	}

	// ---- Cooling chain ------------------------------------------------------
	const twoHourRule = warm
		? 'Bei Sommerhitze gilt: maximal 1 Stunde ausserhalb der Kühlung, dann zurück oder verbrauchen.'
		: 'Maximal 2 Stunden ausserhalb der Kühlung, dann zurück in die Kühlung oder verbrauchen.';
	const cooling: HygieneItem[] = [
		{
			title: 'Kühlschrank auf 5 °C',
			detail:
				'Thermometer hineinlegen und täglich ablesen. Rohes Fleisch immer ganz unten und abgedeckt, damit nichts auf andere Lebensmittel tropft.',
			critical: true
		},
		{ title: 'Kühlkette', detail: twoHourRule, critical: warm },
		{
			title: 'Reste',
			detail:
				'Innerhalb von 2 Stunden auf Kühlschranktemperatur bringen (flach ausbreiten, nicht im Kessel stehen lassen), danach maximal 24 Stunden und nur einmal aufwärmen.'
		}
	];
	if (tent) {
		cooling.push(
			{
				title: 'Kühlen ohne Strom',
				detail:
					'Kühlboxen mit Eisakkus, im Schatten, möglichst eingegraben und selten öffnen. Zwei Boxen: eine nur für Fleisch, Fisch und Milchprodukte.',
				because: 'Zeltlager ohne feste Kühlung.',
				critical: true
			},
			{
				title: 'Fleisch am Verbrauchstag kaufen',
				detail:
					'Fleisch, Fisch, Hackfleisch und Frischmilchprodukte am Tag des Verbrauchs einkaufen, nicht auf Vorrat.',
				because: 'Zeltlager: die Kühlkette lässt sich nicht garantieren.'
			},
			{
				title: 'Bach ist kein Kühlschrank',
				detail:
					'Bachwasser kühlt zu wenig und ist nicht hygienisch. Getränke ja, Fleisch oder Milchprodukte nein.',
				because: 'Zeltlager.'
			}
		);
	}
	if (warm) {
		cooling.push({
			title: 'Heikles bei Hitze',
			detail:
				'Hackfleisch, Poulet, rohes Ei, Rahm, Mayonnaise und Desserts mit Rahm sind bei Hitze die häufigste Ursache von Lebensmittelvergiftungen. Im Zweifel streichen.',
			because: 'Sommerlager.'
		});
	}
	if (cold) {
		cooling.push({
			title: 'Frost statt Kühlung',
			detail:
				'Im Winter friert Gemüse draussen durch und wird matschig. Kartoffeln, Salat und Früchte frostfrei lagern.',
			because: 'Winterlager.'
		});
	}

	// ---- Cooking and hot-holding -------------------------------------------
	const cooking: HygieneItem[] = [
		{
			title: 'Kerntemperatur 70 °C',
			detail:
				'Poulet, Hackfleisch, Bratwurst und alles aus Gehacktem müssen im Kern 70 °C erreichen und dort 2 Minuten bleiben – innen nicht mehr rosa, Saft klar.',
			critical: true
		},
		{
			title: 'Warmhalten über 65 °C',
			detail:
				'Essen nicht lauwarm stehen lassen: entweder über 65 °C halten oder rasch abkühlen. Zwischen 10 und 60 °C vermehren sich Keime am schnellsten.',
			critical: true
		},
		{
			title: 'Aufwärmen',
			detail: 'Nur einmal, und dabei richtig heiss (über 70 °C), nicht bloss handwarm.'
		},
		{
			title: 'Auftauen',
			detail:
				'Im Kühlen auftauen, nie bei Raumtemperatur in der Sonne. Auftauwasser von Fleisch wegwerfen und die Schale sofort waschen.'
		}
	];
	if (!ctx.equipment.backofen) {
		cooking.push({
			title: 'Aufwärmen ohne Ofen',
			detail:
				'Im Kessel unter Rühren aufwärmen und mit dem Thermometer prüfen. Auf der Gasflamme wird es am Rand heiss und in der Mitte nicht – gerade dort, wo es zählt.',
			because: 'Keine Backofen vorhanden.'
		});
	}

	// ---- Cross-contamination and allergies ---------------------------------
	const separation: HygieneItem[] = [
		{
			title: 'Getrennte Schneidbretter',
			detail:
				'Ein Brett und ein Messer für rohes Fleisch und Fisch, ein anderes für Salat, Brot und alles Rohe. Nach Fleisch: heiss spülen, nicht nur abwischen.',
			critical: true
		},
		{
			title: 'Reihenfolge beim Rüsten',
			detail: 'Erst alles Rohe, was nicht gekocht wird (Salat, Früchte), danach Fleisch und Fisch.'
		}
	];
	if (ctx.allergies.length > 0) {
		separation.push({
			title: 'Allergieportionen zuerst',
			detail:
				'Die allergenfreie Portion vor allen anderen zubereiten, mit frisch gewaschenem Werkzeug, und sofort abgedeckt und beschriftet beiseitestellen.',
			because: `${ctx.allergies.length} Person(en) mit Allergie oder Unverträglichkeit im Lager.`,
			critical: severe.length > 0
		});
	}
	for (const profile of severe) {
		separation.push({
			title: `${profile.pseudonym}: Anaphylaxie`,
			detail:
				`Auslöser: ${profile.allergens.map(allergenLabel).join(', ')}. Eigenes Brett, eigenes Werkzeug, ` +
				'eigener Kochlöffel. Schon Spuren genügen – auch Krümel, gemeinsame Öle und derselbe Schöpflöffel. ' +
				'Notfallmedikament muss in der Küche bekannt und erreichbar sein, die Lagerleitung ist informiert.',
			critical: true
		});
	}

	// ---- Washing up and water ----------------------------------------------
	const washing: HygieneItem[] = [
		{
			title: 'Spülen in drei Schritten',
			detail:
				'Vorspülen (Reste weg), waschen in heissem Wasser mit Mittel, klar nachspülen. Wasser wechseln, sobald es fettig oder lauwarm ist.',
			critical: true
		},
		{
			title: 'Lufttrocknen',
			detail:
				'Geschirr stehen und abtropfen lassen. Gemeinsame Geschirrtücher verteilen Keime mehr als sie trocknen.'
		},
		{
			title: 'Lappen und Schwämme',
			detail:
				'Täglich wechseln und auskochen oder ersetzen. Nasse Lappen sind die Keimquelle Nr. 1.'
		}
	];
	if (tent) {
		washing.push({
			title: 'Trinkwasser',
			detail:
				'Nur Wasser aus geprüfter Leitung oder Hahnenwasser verwenden. Kanister täglich ausspülen, nie halbvolle Kanister über Nacht in der Sonne stehen lassen.',
			because: 'Zeltlager.',
			critical: true
		});
	}

	// ---- Waste and storage --------------------------------------------------
	const storage: HygieneItem[] = [
		{
			title: 'Abfall geschlossen und weg',
			detail:
				'Deckel drauf, nicht neben dem Rüstplatz, mindestens einmal täglich raus. Nachts tierdicht verschliessen.'
		},
		{
			title: 'Trockenlager',
			detail:
				'Alles in verschlossenen Behältern, nichts offen stehen lassen, nichts direkt auf dem Boden – Paletten oder Harassen darunter.'
		},
		{
			title: 'Kein Essen in den Zelten',
			detail: 'Lockt Tiere an und kommt nie zurück in die Küche.',
			because: tent ? 'Zeltlager.' : 'Gilt auch im Haus für die Schlafräume.'
		}
	];

	// ---- Documentation ------------------------------------------------------
	const docs: HygieneItem[] = [
		{
			title: 'Kühltemperatur notieren',
			detail: 'Einmal täglich die Temperatur ablesen und auf dieses Blatt schreiben.'
		},
		{
			title: 'Bei Verdacht aufschreiben',
			detail:
				'Wenn jemandem schlecht wird: aufschreiben wer, wann, was gegessen. Reste des verdächtigen Essens kühl aufbewahren und nicht wegwerfen.',
			critical: true
		}
	];

	const sections: HygieneSection[] = [
		{ title: 'Personalhygiene', items: personal },
		{ title: 'Kühlkette', items: cooling },
		{ title: 'Garen und Warmhalten', items: cooking },
		{ title: 'Trennen und Allergien', items: separation },
		{ title: 'Spülen und Wasser', items: washing },
		{ title: 'Abfall und Lagerung', items: storage },
		{ title: 'Aufschreiben', items: docs }
	];

	// ---- Warnings to fix before departure ----------------------------------
	const recommendedFridge = Math.round(ctx.heads * FRIDGE_LITERS_PER_HEAD);
	if (!tent && ctx.equipment.kuehlkapazitaetLiter < recommendedFridge) {
		warnings.push(
			`Kühlkapazität ${ctx.equipment.kuehlkapazitaetLiter} l für ${ctx.heads} Personen ist knapp – ` +
				`als Richtwert gelten rund ${recommendedFridge} l. Häufiger frisch einkaufen oder eine Kühlbox mitnehmen.`
		);
	}
	if (ctx.peakFreshLiters && ctx.peakFreshLiters > ctx.equipment.kuehlkapazitaetLiter) {
		warnings.push(
			`Ein Frischeinkauf bringt ~${Math.round(ctx.peakFreshLiters)} l Frischware, die Kühlung fasst ` +
				`${ctx.equipment.kuehlkapazitaetLiter} l. Einkauf aufteilen.`
		);
	}
	if (tent && ctx.equipment.kuehlkapazitaetLiter > 0) {
		warnings.push(
			'Im Zeltlager ist die Kühlung nur so gut wie die Eisakkus – klären, wo sie täglich neu gefroren werden können.'
		);
	}
	if (severe.length > 0) {
		warnings.push(
			`${severe.length} Person(en) mit Anaphylaxie: Notfallmedikament, Standort und Zuständigkeit vor dem Lager schriftlich klären.`
		);
	}
	if (ctx.allergies.length > 0 && ctx.equipment.gasbrenner < 2) {
		warnings.push(
			'Nur eine Kochstelle bei vorhandenen Allergien: die allergenfreie Portion lässt sich kaum getrennt zubereiten.'
		);
	}

	return { sections, warnings };
}
