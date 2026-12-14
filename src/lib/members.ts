/**
 * Showing the people on a camp.
 *
 * A member is an account, so the one thing we always have is the address it
 * signed up with. That is what the owner typed to invite them and what tells
 * two people apart — but it is not what belongs on a chip next to a meal.
 *
 * So the display name wins where there is one: a Pfadiname or a short label,
 * never a civil name (Kapitel 8). Where there is none, the part before the @
 * stands in, which is recognisable to the people on the camp without putting
 * a full address into every list.
 */

import type { CampMember } from './server/camps';

/** What to call somebody: their Pfadiname, else the part before the @. */
export function memberLabel(member: Pick<CampMember, 'email' | 'displayName'>): string {
	const name = member.displayName?.trim();
	if (name) return name;
	const local = member.email.split('@')[0]?.trim();
	return local || member.email;
}

/** The two letters in the round avatar, the way eCamp marks a person. */
export function initialsOf(label: string): string {
	const trimmed = label.trim();
	if (!trimmed) return '?';
	// A dot or an underscore separates words in an address local part just as
	// a space does in a name: "anna.meier" should read AM, not AN.
	const words = trimmed.split(/[\s._-]+/).filter(Boolean);
	if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
	return trimmed.slice(0, 2).toUpperCase();
}

/** Upper bound on a display name — it sits in a chip, not in a paragraph. */
export const DISPLAY_NAME_MAX = 24;
