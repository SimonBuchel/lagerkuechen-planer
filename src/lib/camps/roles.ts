/**
 * What somebody may do with a camp.
 *
 * Two levels, not five. «Leitung» may bring people in and take them out —
 * so a camp whose owner is away at a leaders' weekend can still add the cook
 * who turned up. «Küche» plans the food and does neither.
 *
 * Everybody on a camp sees the allergies. That is what a camp is for, and a
 * camp you would not trust somebody with is one you do not share at all.
 *
 * This lives outside `lib/server` because the browser needs the guard too,
 * and a module under `server/` may not cross into the client.
 */

export type CampRole = 'leitung' | 'kueche';

export const CAMP_ROLES: readonly CampRole[] = ['kueche', 'leitung'];

export const ROLE_LABELS: Record<CampRole, string> = {
	kueche: 'Küche',
	leitung: 'Leitung'
};

export const ROLE_HINTS: Record<CampRole, string> = {
	kueche: 'Plant mit, lädt niemanden ein.',
	leitung: 'Darf zusätzlich Leute hinzufügen und entfernen.'
};

export function isCampRole(value: unknown): value is CampRole {
	return value === 'leitung' || value === 'kueche';
}
