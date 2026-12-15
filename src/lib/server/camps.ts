/**
 * Saving and loading camps (Phase 5).
 *
 * A camp row holds the whole planning state as a JSON document: the imported
 * programme, the camp context and the menu plan, exactly as the browser holds
 * them.
 *
 * Access is never checked separately from the work: every statement carries
 * the caller's account id in its WHERE clause, so a guessed camp id gets a
 * caller nothing. A camp has one owner (`camps.account_id`) and any number of
 * members (`camp_members`), who may read and write it but not delete it or
 * invite others — a shared camp where anybody can delete everything is a
 * shared camp somebody eventually loses.
 *
 * Kapitel 8 applies to what goes in: the context carries allergens from the
 * controlled list against pseudonymous groups, never a name, and the parser
 * strips e-mail addresses out of programme titles before any of this is
 * reached. Personal parts are scrubbed 90 days after the camp ends; the
 * `deletion_due` column the schema generates drives that, and `purgeDueCamps`
 * below does it.
 */

import { db } from './db';
import { isCampRole, type CampRole } from '$lib/camps/roles';

/** What a camp list shows, without the state document. */
export interface CampSummary {
	id: string;
	name: string;
	place: string | null;
	startDate: string;
	endDate: string;
	updatedAt: string;
	/** Null until the 90-day deletion has run on this camp. */
	purgedAt: string | null;
}

/** A camp with its saved planning state. */
export interface SavedCamp extends CampSummary {
	state: unknown;
}

/** The fields a save supplies. */
export interface CampInput {
	name: string;
	place: string | null;
	startDate: string;
	endDate: string;
	state: unknown;
}

/** Why a save or load could not happen. */
export type CampError =
	'no-database' | 'not-found' | 'no-account' | 'already-member' | 'not-owner' | 'bad-role';

export type { CampRole };

export type CampResult<T> = { ok: true; value: T } | { ok: false; error: CampError };

/**
 * A row as the queries below return it.
 *
 * The two dates come back as text, not as `Date`: a `date` column turned into
 * a JS `Date` and back through `toISOString()` shifts by a day in any zone
 * east of UTC, which is every zone this app runs in. Postgres formats them.
 */
interface CampRow {
	id: string;
	name: string;
	place: string | null;
	start_date: string;
	end_date: string;
	updated_at: Date;
	purged_at: Date | null;
	state?: unknown;
}

function toSummary(row: CampRow): CampSummary {
	return {
		id: row.id,
		name: row.name,
		place: row.place,
		startDate: row.start_date,
		endDate: row.end_date,
		updatedAt: row.updated_at.toISOString(),
		purgedAt: row.purged_at ? row.purged_at.toISOString() : null
	};
}

/** The account's camps, most recently changed first. */
export async function listCamps(accountId: string): Promise<CampResult<CampSummary[]>> {
	const sql = db();
	if (!sql) return { ok: false, error: 'no-database' };
	const rows = await sql<CampRow[]>`
		SELECT id, name, place, to_char(start_date, 'YYYY-MM-DD') AS start_date,
		       to_char(end_date, 'YYYY-MM-DD') AS end_date, updated_at, purged_at
		FROM camps
		WHERE account_id = ${accountId}
		   OR id IN (SELECT camp_id FROM camp_members WHERE account_id = ${accountId})
		ORDER BY updated_at DESC
	`;
	return { ok: true, value: rows.map(toSummary) };
}

/** One camp with its state, if it belongs to this account. */
export async function loadCamp(accountId: string, id: string): Promise<CampResult<SavedCamp>> {
	const sql = db();
	if (!sql) return { ok: false, error: 'no-database' };
	const rows = await sql<CampRow[]>`
		SELECT id, name, place, to_char(start_date, 'YYYY-MM-DD') AS start_date,
		       to_char(end_date, 'YYYY-MM-DD') AS end_date, updated_at, purged_at, state
		FROM camps
		WHERE id = ${id}
		  AND (account_id = ${accountId}
		       OR id IN (SELECT camp_id FROM camp_members WHERE account_id = ${accountId}))
	`;
	const row = rows[0];
	if (!row) return { ok: false, error: 'not-found' };
	return { ok: true, value: { ...toSummary(row), state: row.state ?? {} } };
}

/** Creates a camp and returns it. */
export async function createCamp(
	accountId: string,
	input: CampInput
): Promise<CampResult<CampSummary>> {
	const sql = db();
	if (!sql) return { ok: false, error: 'no-database' };
	const rows = await sql<CampRow[]>`
		INSERT INTO camps (account_id, name, place, start_date, end_date, state)
		VALUES (${accountId}, ${input.name}, ${input.place},
		        ${input.startDate}::date, ${input.endDate}::date, ${sql.json(input.state as never)})
		RETURNING id, name, place, to_char(start_date, 'YYYY-MM-DD') AS start_date,
		          to_char(end_date, 'YYYY-MM-DD') AS end_date, updated_at, purged_at
	`;
	return { ok: true, value: toSummary(rows[0]) };
}

/**
 * Overwrites an existing camp.
 *
 * The account id is part of the WHERE clause rather than checked beforehand,
 * so a camp belonging to somebody else is not found instead of being written.
 */
export async function updateCamp(
	accountId: string,
	id: string,
	input: CampInput
): Promise<CampResult<CampSummary>> {
	const sql = db();
	if (!sql) return { ok: false, error: 'no-database' };
	const rows = await sql<CampRow[]>`
		UPDATE camps
		SET name = ${input.name},
		    place = ${input.place},
		    start_date = ${input.startDate}::date,
		    end_date = ${input.endDate}::date,
		    state = ${sql.json(input.state as never)},
		    updated_at = now(),
		    -- Writing fresh data un-purges the camp: the clock restarts from
		    -- the new end date, which the generated deletion_due follows.
		    purged_at = NULL
		WHERE id = ${id}
		  AND (account_id = ${accountId}
		       OR id IN (SELECT camp_id FROM camp_members WHERE account_id = ${accountId}))
		RETURNING id, name, place, to_char(start_date, 'YYYY-MM-DD') AS start_date,
		          to_char(end_date, 'YYYY-MM-DD') AS end_date, updated_at, purged_at
	`;
	const row = rows[0];
	if (!row) return { ok: false, error: 'not-found' };
	return { ok: true, value: toSummary(row) };
}

/**
 * Everybody who has access to a camp: the owner first, then the members.
 *
 * The e-mail address is part of it because that is what the owner invited and
 * what lets them tell two people apart. The display name is a Pfadiname or a
 * short label (Kapitel 8); where there is none, the caller falls back to the
 * part before the @ rather than showing a blank row.
 */
export interface CampMember {
	accountId: string;
	email: string;
	displayName: string | null;
	owner: boolean;
	role: CampRole;
}

interface MemberRow {
	account_id: string;
	email: string;
	display_name: string | null;
	owner: boolean;
	role: string;
}

/**
 * Whether somebody may bring people onto a camp or take them off.
 *
 * The owner always may. A member may if they are «leitung» — because a camp
 * whose owner is away at a leaders' weekend still has to be able to add the
 * cook who turned up.
 */
async function mayManage(accountId: string, campId: string): Promise<boolean> {
	const sql = db();
	if (!sql) return false;
	const rows = await sql`
		SELECT 1 FROM camps WHERE id = ${campId} AND account_id = ${accountId}
		UNION ALL
		SELECT 1 FROM camp_members
		WHERE camp_id = ${campId} AND account_id = ${accountId} AND role = 'leitung'
	`;
	return rows.length > 0;
}

/** The camp's owner and members, if the caller may see the camp at all. */
export async function listMembers(
	accountId: string,
	campId: string
): Promise<CampResult<CampMember[]>> {
	const sql = db();
	if (!sql) return { ok: false, error: 'no-database' };
	// One query, not two: the visibility check and the list are the same
	// question, and splitting them is how the two drift apart.
	const rows = await sql<MemberRow[]>`
		SELECT a.id AS account_id, a.email, a.display_name, true AS owner, 'leitung' AS role
		FROM camps c JOIN accounts a ON a.id = c.account_id
		WHERE c.id = ${campId}
		  AND (c.account_id = ${accountId}
		       OR c.id IN (SELECT camp_id FROM camp_members WHERE account_id = ${accountId}))
		UNION ALL
		SELECT a.id, a.email, a.display_name, false, m.role
		FROM camp_members m
		JOIN accounts a ON a.id = m.account_id
		JOIN camps c ON c.id = m.camp_id
		WHERE m.camp_id = ${campId}
		  AND (c.account_id = ${accountId}
		       OR c.id IN (SELECT camp_id FROM camp_members WHERE account_id = ${accountId}))
		ORDER BY owner DESC, email
	`;
	if (rows.length === 0) return { ok: false, error: 'not-found' };
	return {
		ok: true,
		value: rows.map((r) => ({
			accountId: r.account_id,
			email: r.email,
			displayName: r.display_name,
			owner: r.owner,
			role: isCampRole(r.role) ? r.role : 'kueche'
		}))
	};
}

/**
 * Adds an existing account to a camp, by the address it signed up with.
 *
 * Only the owner may do this. An address without an account is refused
 * rather than stored as a pending invitation: we would have to mail it, and
 * a mail that never arrives looks exactly like one that did.
 */
export async function addMember(
	accountId: string,
	campId: string,
	email: string,
	role: CampRole = 'kueche'
): Promise<CampResult<CampMember>> {
	const sql = db();
	if (!sql) return { ok: false, error: 'no-database' };
	const normalized = email.trim().toLowerCase();

	if (!(await mayManage(accountId, campId))) return { ok: false, error: 'not-owner' };

	const found = await sql<{ id: string; email: string; display_name: string | null }[]>`
		SELECT id, email, display_name FROM accounts WHERE lower(email) = ${normalized}
	`;
	const account = found[0];
	if (!account) return { ok: false, error: 'no-account' };
	// The owner is already on the camp; adding them again would show them twice.
	if (account.id === accountId) return { ok: false, error: 'already-member' };

	const inserted = await sql`
		INSERT INTO camp_members (camp_id, account_id, role)
		VALUES (${campId}, ${account.id}, ${role})
		ON CONFLICT DO NOTHING
	`;
	if (inserted.count === 0) return { ok: false, error: 'already-member' };

	return {
		ok: true,
		value: {
			accountId: account.id,
			email: account.email,
			displayName: account.display_name,
			owner: false,
			role
		}
	};
}

/**
 * Changes what somebody may do on a camp.
 *
 * The owner's own row is not here and has no role to change: a camp whose
 * owner could demote themselves is a camp that can end up with nobody able
 * to delete it.
 */
export async function setMemberRole(
	accountId: string,
	campId: string,
	memberId: string,
	role: CampRole
): Promise<CampResult<null>> {
	const sql = db();
	if (!sql) return { ok: false, error: 'no-database' };
	if (!(await mayManage(accountId, campId))) return { ok: false, error: 'not-owner' };
	const rows = await sql`
		UPDATE camp_members SET role = ${role}
		WHERE camp_id = ${campId} AND account_id = ${memberId}
	`;
	if (rows.count === 0) return { ok: false, error: 'not-found' };
	return { ok: true, value: null };
}

/**
 * Removes somebody from a camp.
 *
 * The owner may remove anybody; a member may remove themselves, which is how
 * you leave a camp you were added to by mistake. The owner cannot be removed
 * at all — a camp without an owner has nobody who can delete it.
 */
export async function removeMember(
	accountId: string,
	campId: string,
	memberId: string
): Promise<CampResult<null>> {
	const sql = db();
	if (!sql) return { ok: false, error: 'no-database' };
	if (accountId !== memberId && !(await mayManage(accountId, campId))) {
		return { ok: false, error: 'not-owner' };
	}
	const rows = await sql`
		DELETE FROM camp_members WHERE camp_id = ${campId} AND account_id = ${memberId}
	`;
	if (rows.count === 0) return { ok: false, error: 'not-found' };
	return { ok: true, value: null };
}

/**
 * Deletes a camp. Cascades to its persons, allergies, consents and members.
 *
 * Owner only, and deliberately so: a member who leaves should lose their own
 * access, not everybody's camp.
 */
export async function deleteCamp(accountId: string, id: string): Promise<CampResult<null>> {
	const sql = db();
	if (!sql) return { ok: false, error: 'no-database' };
	const rows = await sql`DELETE FROM camps WHERE id = ${id} AND account_id = ${accountId}`;
	if (rows.count === 0) return { ok: false, error: 'not-found' };
	return { ok: true, value: null };
}

/**
 * Removes the personal data of camps whose 90 days are up (Kapitel 8).
 *
 * The camp itself survives, so a leader still sees that it existed and can
 * reuse its menu. What goes is the state document, which is where the
 * allergen entries live. This is deliberately not a `DELETE`: losing the
 * whole camp without warning would be a worse surprise than losing the part
 * the law requires us to lose.
 *
 * @returns how many camps were scrubbed, or `null` without a database.
 */
export async function purgeDueCamps(): Promise<number | null> {
	const sql = db();
	if (!sql) return null;
	const rows = await sql`
		UPDATE camps
		SET state = '{}'::jsonb, purged_at = now()
		WHERE deletion_due <= current_date AND purged_at IS NULL
	`;
	return rows.count;
}
