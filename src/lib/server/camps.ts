/**
 * Saving and loading camps (Phase 5).
 *
 * A camp row holds the whole planning state as a JSON document: the imported
 * programme, the camp context and the menu plan, exactly as the browser holds
 * them. Everything is scoped to one account — every statement here carries the
 * account id in its WHERE clause, so a guessed camp id gets a caller nothing.
 *
 * Kapitel 8 applies to what goes in: the context carries allergens from the
 * controlled list against pseudonymous groups, never a name, and the parser
 * strips e-mail addresses out of programme titles before any of this is
 * reached. Personal parts are scrubbed 90 days after the camp ends; the
 * `deletion_due` column the schema generates drives that, and `purgeDueCamps`
 * below does it.
 */

import { db } from './db';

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
export type CampError = 'no-database' | 'not-found';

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
		WHERE id = ${id} AND account_id = ${accountId}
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
		WHERE id = ${id} AND account_id = ${accountId}
		RETURNING id, name, place, to_char(start_date, 'YYYY-MM-DD') AS start_date,
		          to_char(end_date, 'YYYY-MM-DD') AS end_date, updated_at, purged_at
	`;
	const row = rows[0];
	if (!row) return { ok: false, error: 'not-found' };
	return { ok: true, value: toSummary(row) };
}

/**
 * Changes a camp's name and place, leaving its state untouched.
 *
 * Separate from {@link updateCamp} because a rename must not restart the
 * retention clock or rewrite the state document: the person fixing a typo is
 * not the person who planned the camp, and the two should not be able to
 * overwrite each other by accident.
 */
export async function renameCamp(
	accountId: string,
	id: string,
	label: { name: string; place: string | null }
): Promise<CampResult<CampSummary>> {
	const sql = db();
	if (!sql) return { ok: false, error: 'no-database' };
	const rows = await sql<CampRow[]>`
		UPDATE camps
		SET name = ${label.name}, place = ${label.place}, updated_at = now()
		WHERE id = ${id} AND account_id = ${accountId}
		RETURNING id, name, place, to_char(start_date, 'YYYY-MM-DD') AS start_date,
		          to_char(end_date, 'YYYY-MM-DD') AS end_date, updated_at, purged_at
	`;
	const row = rows[0];
	if (!row) return { ok: false, error: 'not-found' };
	return { ok: true, value: toSummary(row) };
}

/** Deletes a camp. Cascades to its persons, allergies and consents. */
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
