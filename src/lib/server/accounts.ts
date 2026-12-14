/**
 * Accounts and single-use login links (Phase 5).
 *
 * Every function here tolerates a missing database and says so in its return
 * value rather than throwing. Without one the app still works: sign-in falls
 * back to a link that is valid for its full 15 minutes instead of exactly
 * once, and camps stay in the browser. That keeps local development and a
 * first deployment free of setup, and it keeps the failure of a database the
 * hosting platform owns from taking the planner down with it.
 */

import { db } from './db';

/** A row of `accounts`, minus the columns no caller needs. */
export interface Account {
	id: string;
	email: string;
	subscription: string;
}

/** Lower-cases and trims, so one address is one account. */
export function normalizeEmail(email: string): string {
	return email.trim().toLowerCase();
}

/**
 * The account for `email`, created on first sign-in.
 *
 * @returns the account, or `null` when no database is configured.
 */
export async function findOrCreateAccount(email: string): Promise<Account | null> {
	const sql = db();
	if (!sql) return null;
	const address = normalizeEmail(email);
	const rows = await sql<Account[]>`
		INSERT INTO accounts (email)
		VALUES (${address})
		ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email
		RETURNING id, email, subscription
	`;
	return rows[0] ?? null;
}

/** The account for `email`, or `null` if there is none (or no database). */
export async function findAccount(email: string): Promise<Account | null> {
	const sql = db();
	if (!sql) return null;
	const rows = await sql<Account[]>`
		SELECT id, email, subscription FROM accounts WHERE email = ${normalizeEmail(email)}
	`;
	return rows[0] ?? null;
}

/**
 * Records a pending login link and returns its id, which goes into the token.
 *
 * @returns the challenge id, or `null` when there is no database — the caller
 *   then issues a token without one, which stays valid for its whole lifetime.
 */
export async function createLoginChallenge(
	email: string,
	ttlSeconds: number
): Promise<string | null> {
	const sql = db();
	if (!sql) return null;
	const rows = await sql<{ id: string }[]>`
		INSERT INTO login_challenges (email, expires_at)
		VALUES (${normalizeEmail(email)}, now() + make_interval(secs => ${ttlSeconds}))
		RETURNING id
	`;
	return rows[0]?.id ?? null;
}

/** Why a login link was refused. */
export type ChallengeRejection = 'unknown' | 'already-used' | 'expired' | 'wrong-email';

export type ChallengeResult =
	| { ok: true }
	/** No database: the token's own signature and expiry are all we have. */
	| { ok: true; unchecked: true }
	| { ok: false; reason: ChallengeRejection };

/**
 * Spends a login link, so it cannot be used a second time.
 *
 * The check and the write are one statement: two sign-ins racing on the same
 * link would both pass a separate `SELECT`, and exactly one passes this.
 *
 * @param id the challenge id carried in the token
 * @param email the address the token claims, compared against the stored one
 */
export async function consumeLoginChallenge(
	id: string | undefined,
	email: string
): Promise<ChallengeResult> {
	const sql = db();
	if (!sql) return { ok: true, unchecked: true };
	// A token minted before the database existed has no id to spend.
	if (!id) return { ok: false, reason: 'unknown' };

	const rows = await sql<{ email: string }[]>`
		UPDATE login_challenges
		SET consumed_at = now()
		WHERE id = ${id} AND consumed_at IS NULL AND expires_at > now()
		RETURNING email
	`;
	if (rows.length > 0) {
		// The address is compared after the row is spent: a mismatch means a
		// tampered token, and that link should be dead either way.
		return rows[0].email === normalizeEmail(email)
			? { ok: true }
			: { ok: false, reason: 'wrong-email' };
	}

	// Nothing was updated — say why, without a second round trip deciding it.
	const existing = await sql<{ consumed_at: Date | null; expires_at: Date }[]>`
		SELECT consumed_at, expires_at FROM login_challenges WHERE id = ${id}
	`;
	if (existing.length === 0) return { ok: false, reason: 'unknown' };
	if (existing[0].consumed_at) return { ok: false, reason: 'already-used' };
	return { ok: false, reason: 'expired' };
}

/**
 * Deletes login links that expired over a day ago.
 *
 * Kept for a day rather than deleted on expiry, so that a reused link can
 * still be told apart from an unknown one and reported as such.
 *
 * @returns how many rows went, or `null` without a database.
 */
export async function pruneLoginChallenges(): Promise<number | null> {
	const sql = db();
	if (!sql) return null;
	const rows = await sql`
		DELETE FROM login_challenges WHERE expires_at < now() - interval '1 day'
	`;
	return rows.count;
}

/**
 * The display name of an account: a Pfadiname or a short label.
 *
 * It is what the people on a shared camp see instead of each other's
 * addresses. Kapitel 8 rules out civil names here as everywhere else — the
 * field is labelled accordingly, and the length cap keeps it a label rather
 * than a sentence.
 */
export async function readDisplayName(email: string): Promise<string | null> {
	const sql = db();
	if (!sql) return null;
	const rows = await sql<{ display_name: string | null }[]>`
		SELECT display_name FROM accounts WHERE email = ${normalizeEmail(email)}
	`;
	return rows[0]?.display_name ?? null;
}

/** Sets or clears the display name. An empty value stores NULL, not ''. */
export async function writeDisplayName(email: string, name: string): Promise<boolean> {
	const sql = db();
	if (!sql) return false;
	const trimmed = name.trim().slice(0, 24);
	const rows = await sql`
		UPDATE accounts SET display_name = ${trimmed || null}
		WHERE email = ${normalizeEmail(email)}
	`;
	return rows.count > 0;
}
