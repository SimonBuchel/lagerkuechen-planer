/**
 * Validation and clamping for the camp context.
 *
 * The context arrives from two untrusted places: the browser's storage (which
 * may hold data written by an older version, by another tab, or edited by
 * hand) and the setup form (where a number field happily yields `NaN`, a
 * negative value, or 10^9 people). Both end up in the quantity engine, so a
 * bad value does not fail where it was entered — it surfaces much later as a
 * nonsensical shopping list or a crash deep in a calculation.
 *
 * Everything here is pure and total: `sanitizeCampContext` always returns a
 * usable context, falling back field by field rather than discarding the lot.
 */

import { ALLERGEN_KEYS } from '../allergens/data';
import type { Allergen, AllergyProfile, Severity } from '../allergens/types';
import { DIET_HABIT_KEYS, type DietHabit } from '../diet/habits';
import type { CampType, Season } from '../menu/diet';
import type { ActivityLevel, AgeBand, PersonGroup, Role } from '../quantities/types';
import type { CampContext } from './session.svelte';
import { sanitizeTeam } from './team';

const ROLES: ReadonlySet<Role> = new Set(['teilnehmende', 'leitende', 'kuechenteam', 'besuch']);
const AGE_BANDS: ReadonlySet<AgeBand> = new Set(['6-10', '11-14', '15-17', '18+']);
const ACTIVITIES: ReadonlySet<ActivityLevel> = new Set(['ruhetag', 'normal', 'sport', 'bau']);
const SEASONS: ReadonlySet<Season> = new Set(['fruehling', 'sommer', 'herbst', 'winter']);
const CAMP_TYPES: ReadonlySet<CampType> = new Set(['zelt', 'haus']);
const SEVERITIES: ReadonlySet<Severity> = new Set([
	'unvertraeglichkeit',
	'allergie',
	'anaphylaxie'
]);

/**
 * Upper bounds. They are not security boundaries — the data never leaves the
 * device — but they keep one mistyped digit from freezing the browser in a
 * calculation over a million portions.
 */
export const LIMITS = {
	groups: 50,
	countPerGroup: 2000,
	dietCount: 2000,
	burners: 100,
	kettles: 20,
	kettleLiters: 1000,
	fridgeLiters: 100_000,
	budgetPerPersonDay: 1000,
	profiles: 500,
	pseudonymLength: 40
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A finite number clamped into `[min, max]`, or `fallback` when unusable. */
export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
	const n = typeof value === 'number' ? value : Number(value);
	if (!Number.isFinite(n)) return fallback;
	return Math.min(max, Math.max(min, n));
}

/** Like {@link clampNumber} but rounded to a whole number. */
function clampInteger(value: unknown, min: number, max: number, fallback: number): number {
	return Math.round(clampNumber(value, min, max, fallback));
}

function pickFrom<T extends string>(value: unknown, allowed: ReadonlySet<T>, fallback: T): T {
	return typeof value === 'string' && allowed.has(value as T) ? (value as T) : fallback;
}

function asBoolean(value: unknown, fallback: boolean): boolean {
	return typeof value === 'boolean' ? value : fallback;
}

function asArray(value: unknown): unknown[] {
	return Array.isArray(value) ? value : [];
}

function sanitizeGroups(value: unknown, fallback: PersonGroup[]): PersonGroup[] {
	const groups = asArray(value)
		.slice(0, LIMITS.groups)
		.filter(isRecord)
		.map((raw) => ({
			role: pickFrom<Role>(raw.role, ROLES, 'teilnehmende'),
			ageBand: pickFrom<AgeBand>(raw.ageBand, AGE_BANDS, '11-14'),
			count: clampInteger(raw.count, 0, LIMITS.countPerGroup, 0)
		}));
	return groups.length > 0 ? groups : fallback;
}

function sanitizeDiet(value: unknown, fallback: CampContext['diet']): CampContext['diet'] {
	if (!isRecord(value)) return fallback;
	const count = (key: keyof CampContext['diet']): number =>
		clampInteger(value[key], 0, LIMITS.dietCount, fallback[key]);
	return {
		vegetarisch: count('vegetarisch'),
		vegan: count('vegan'),
		halal: count('halal'),
		koscher: count('koscher')
	};
}

function sanitizeKettles(value: unknown, fallback: number[]): number[] {
	if (!Array.isArray(value)) return fallback;
	return value
		.map((entry) => clampNumber(entry, 0, LIMITS.kettleLiters, 0))
		.filter((liters) => liters > 0)
		.slice(0, LIMITS.kettles);
}

function sanitizeEquipment(
	value: unknown,
	fallback: CampContext['equipment']
): CampContext['equipment'] {
	if (!isRecord(value)) return fallback;
	return {
		gasbrenner: clampInteger(value.gasbrenner, 0, LIMITS.burners, fallback.gasbrenner),
		kesselLiter: sanitizeKettles(value.kesselLiter, fallback.kesselLiter),
		backofen: asBoolean(value.backofen, fallback.backofen),
		kuehlkapazitaetLiter: clampInteger(
			value.kuehlkapazitaetLiter,
			0,
			LIMITS.fridgeLiters,
			fallback.kuehlkapazitaetLiter
		)
	};
}

function sanitizeKeys<T extends string>(value: unknown, allowed: ReadonlySet<T>): T[] {
	const keys = asArray(value).filter(
		(entry): entry is T => typeof entry === 'string' && allowed.has(entry as T)
	);
	return [...new Set(keys)];
}

/**
 * Keeps only profiles the controlled lists allow. An entry naming an unknown
 * allergen is not dropped wholesale — the unknown key is removed and the rest
 * is kept, so a stale key from an older version cannot silently delete
 * somebody's allergy.
 */
function sanitizeAllergies(value: unknown): AllergyProfile[] {
	return asArray(value)
		.slice(0, LIMITS.profiles)
		.filter(isRecord)
		.map((raw) => ({
			pseudonym: String(raw.pseudonym ?? '')
				.trim()
				.slice(0, LIMITS.pseudonymLength),
			allergens: sanitizeKeys<Allergen>(raw.allergens, ALLERGEN_KEYS),
			severity: pickFrom<Severity>(raw.severity, SEVERITIES, 'allergie'),
			habits: sanitizeKeys<DietHabit>(raw.habits, DIET_HABIT_KEYS)
		}))
		.filter((profile) => profile.pseudonym.length > 0)
		.filter((profile) => profile.allergens.length > 0 || profile.habits.length > 0);
}

/**
 * Turns an untrusted value into a usable {@link CampContext}.
 *
 * @param raw the parsed value, of unknown shape
 * @param fallback the defaults to fall back to, field by field
 */
/** The starting point for a new camp: a plausible, coherent tent camp. */
export function defaultCampContext(): CampContext {
	return {
		groups: [
			{ role: 'teilnehmende', ageBand: '11-14', count: 24 },
			{ role: 'leitende', ageBand: '18+', count: 5 },
			{ role: 'kuechenteam', ageBand: '18+', count: 2 }
		],
		diet: { vegetarisch: 3, vegan: 1, halal: 0, koscher: 0 },
		activity: 'normal',
		// Default is a tent camp, so no oven by default (stays coherent with campType).
		equipment: { gasbrenner: 4, kesselLiter: [30, 50], backofen: false, kuehlkapazitaetLiter: 200 },
		allergies: [],
		budgetPerPersonDay: 12,
		grossverbraucher: false,
		season: 'sommer',
		campType: 'zelt',
		kitchenTeam: []
	};
}

export function sanitizeCampContext(raw: unknown, fallback: CampContext): CampContext {
	if (!isRecord(raw)) return fallback;
	return {
		groups: sanitizeGroups(raw.groups, fallback.groups),
		diet: sanitizeDiet(raw.diet, fallback.diet),
		activity: pickFrom<ActivityLevel>(raw.activity, ACTIVITIES, fallback.activity),
		equipment: sanitizeEquipment(raw.equipment, fallback.equipment),
		allergies: sanitizeAllergies(raw.allergies),
		budgetPerPersonDay: clampNumber(
			raw.budgetPerPersonDay,
			0,
			LIMITS.budgetPerPersonDay,
			fallback.budgetPerPersonDay
		),
		grossverbraucher: asBoolean(raw.grossverbraucher, fallback.grossverbraucher),
		season: pickFrom<Season>(raw.season, SEASONS, fallback.season),
		campType: pickFrom<CampType>(raw.campType, CAMP_TYPES, fallback.campType),
		kitchenTeam: sanitizeTeam(raw.kitchenTeam)
	};
}
