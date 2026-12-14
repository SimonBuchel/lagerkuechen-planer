/**
 * The kitchen team: who can be made responsible for a meal.
 *
 * eCamp picks the responsible person from the camp's user accounts. This app
 * has no invitations and no second account per camp, so the team is a short
 * list the user keeps themselves.
 *
 * **Kapitel 8 — keine Klarnamen.** A member is identified by a Pfadiname or a
 * short label, never by a civil name. That is not a limitation we invented for
 * the sake of it: it is how a Pfadi kitchen rota is written anyway, and it is
 * what keeps a camp's personal data out of the database.
 */

/** Upper bounds — a kitchen team is small, and the field is free text. */
export const TEAM_LIMITS = { members: 30, labelLength: 24 } as const;

export interface TeamMember {
	/** Stable across renames, so an assignment survives a corrected spelling. */
	id: string;
	/** Pfadiname or short label, e.g. «Chisel» or «KT-1». */
	label: string;
}

/** The two letters shown in the round avatar, the way eCamp does it. */
export function initialsOf(label: string): string {
	const trimmed = label.trim();
	if (!trimmed) return '?';
	const words = trimmed.split(/\s+/);
	if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
	return trimmed.slice(0, 2).toUpperCase();
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Turns an untrusted value into a usable team.
 *
 * Entries without a label are dropped rather than kept as a blank row: a
 * nameless member cannot be told apart from another in any list that matters.
 */
export function sanitizeTeam(value: unknown): TeamMember[] {
	if (!Array.isArray(value)) return [];
	const seen = new Set<string>();
	const members: TeamMember[] = [];
	for (const raw of value.slice(0, TEAM_LIMITS.members)) {
		if (!isRecord(raw)) continue;
		const id = typeof raw.id === 'string' ? raw.id.slice(0, 64) : '';
		const label =
			typeof raw.label === 'string' ? raw.label.trim().slice(0, TEAM_LIMITS.labelLength) : '';
		if (!id || !label || seen.has(id)) continue;
		seen.add(id);
		members.push({ id, label });
	}
	return members;
}

/** A fresh member id. `randomUUID` is not everywhere, so there is a fallback. */
export function newMemberId(): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return crypto.randomUUID();
	}
	return `kt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
