/**
 * Registering and signing in with a password, and linking a Google account.
 *
 * All three paths end at the same row in `accounts`, keyed by e-mail: someone
 * who registered with a password and later uses "sign in with Google" gets
 * their own camps, not a second empty account.
 *
 * Nothing here says whether an address is known. Every failure that a
 * stranger could trigger returns the same `invalid` outcome, because the
 * difference between "no such account" and "wrong password" is a way to find
 * out who has signed up.
 */

import { db } from './db';
import { normalizeEmail, type Account } from './accounts';
import { hashPassword, needsRehash, verifyPassword } from './passwords';

/** An account row with the columns sign-in needs. */
interface CredentialRow {
	id: string;
	email: string;
	subscription: string;
	password_hash: string | null;
	email_verified_at: Date | null;
}

function toAccount(row: CredentialRow): Account {
	return { id: row.id, email: row.email, subscription: row.subscription };
}

export type SignInResult =
	{ ok: true; account: Account } | { ok: false; reason: 'invalid' | 'no-database' };

export type RegisterResult =
	{ ok: true; account: Account } | { ok: false; reason: 'taken' | 'no-database' };

/**
 * Checks an e-mail and password against the stored hash.
 *
 * A missing account still costs a hash computation. Returning early would
 * make "unknown address" measurably faster than "wrong password", which is
 * the same disclosure the identical message is meant to prevent.
 */
export async function signInWithPassword(email: string, password: string): Promise<SignInResult> {
	const sql = db();
	if (!sql) return { ok: false, reason: 'no-database' };

	const rows = await sql<CredentialRow[]>`
		SELECT id, email, subscription, password_hash, email_verified_at
		FROM accounts WHERE email = ${normalizeEmail(email)}
	`;
	const row = rows[0];

	if (!row?.password_hash) {
		// Hash against a throwaway value so the timing matches a real check.
		await hashPassword(password);
		return { ok: false, reason: 'invalid' };
	}

	if (!(await verifyPassword(password, row.password_hash))) {
		return { ok: false, reason: 'invalid' };
	}

	// Quietly upgrade a hash made with older parameters. The user has just
	// proved the password, so this is the only moment it can be done.
	if (needsRehash(row.password_hash)) {
		const upgraded = await hashPassword(password);
		await sql`UPDATE accounts SET password_hash = ${upgraded} WHERE id = ${row.id}`;
	}

	return { ok: true, account: toAccount(row) };
}

/**
 * Creates an account with a password.
 *
 * An address that already exists is reported as `taken`. That does disclose
 * membership — but a registration form has to: silently doing nothing would
 * leave someone staring at a form that never works, and letting it through
 * would hand over somebody else's camps. The sign-in form, where a stranger
 * would actually go fishing, discloses nothing.
 */
export async function registerWithPassword(
	email: string,
	password: string
): Promise<RegisterResult> {
	const sql = db();
	if (!sql) return { ok: false, reason: 'no-database' };

	const hash = await hashPassword(password);
	const rows = await sql<CredentialRow[]>`
		INSERT INTO accounts (email, password_hash)
		VALUES (${normalizeEmail(email)}, ${hash})
		ON CONFLICT (email) DO NOTHING
		RETURNING id, email, subscription, password_hash, email_verified_at
	`;
	const row = rows[0];
	return row ? { ok: true, account: toAccount(row) } : { ok: false, reason: 'taken' };
}

/** Sets or replaces the password of an existing account. */
export async function setPassword(accountId: string, password: string): Promise<boolean> {
	const sql = db();
	if (!sql) return false;
	const hash = await hashPassword(password);
	const rows = await sql`
		UPDATE accounts
		SET password_hash = ${hash}, email_verified_at = COALESCE(email_verified_at, now())
		WHERE id = ${accountId}
		RETURNING id
	`;
	return rows.count > 0;
}

/** Marks the address as confirmed. Clicking a link to this account proves it. */
export async function markEmailVerified(email: string): Promise<void> {
	const sql = db();
	if (!sql) return;
	await sql`
		UPDATE accounts SET email_verified_at = COALESCE(email_verified_at, now())
		WHERE email = ${normalizeEmail(email)}
	`;
}

/** What Google tells us about the person signing in. */
export interface GoogleIdentity {
	/** Google's stable user id. Not the address, which can change. */
	sub: string;
	email: string;
	emailVerified: boolean;
}

/**
 * Finds or creates the account behind a Google identity.
 *
 * Matched on `sub` first, then on the address, which is what links a Google
 * sign-in to an account that already registered with a password. The `sub`
 * is written at that moment, so later sign-ins match on it directly even if
 * the person changes their Google address.
 *
 * @returns the account, or `null` when the address is unverified at Google —
 *   an unverified address proves nothing about who owns it.
 */
export async function signInWithGoogle(identity: GoogleIdentity): Promise<Account | null> {
	const sql = db();
	if (!sql || !identity.emailVerified) return null;

	const bySub = await sql<CredentialRow[]>`
		SELECT id, email, subscription, password_hash, email_verified_at
		FROM accounts WHERE google_sub = ${identity.sub}
	`;
	if (bySub[0]) return toAccount(bySub[0]);

	const linked = await sql<CredentialRow[]>`
		INSERT INTO accounts (email, google_sub, email_verified_at)
		VALUES (${normalizeEmail(identity.email)}, ${identity.sub}, now())
		ON CONFLICT (email) DO UPDATE
			SET google_sub = COALESCE(accounts.google_sub, EXCLUDED.google_sub),
			    email_verified_at = COALESCE(accounts.email_verified_at, now())
		RETURNING id, email, subscription, password_hash, email_verified_at
	`;
	return linked[0] ? toAccount(linked[0]) : null;
}
