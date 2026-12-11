/**
 * The database connection (Phase 5).
 *
 * PostgreSQL in an EU or CH region with encryption at rest, as Kapitel 8
 * requires. Neon, Supabase EU and Vercel Postgres all satisfy that; the client
 * is the vendor-neutral `postgres` driver, so moving between them is a change
 * of `DATABASE_URL` and nothing else.
 *
 * The connection is created lazily and only once. Serverless functions are
 * frozen and thawed between requests, so a module-level connection would be
 * opened on cold start even for requests that never touch the database.
 *
 * Every caller must handle `null`: the app is designed to run without a
 * database, storing a camp in the browser instead. That is not a degraded
 * mode to apologise for — it is how someone uses the planner before they
 * decide to sign up at all.
 */

import postgres from 'postgres';
import { config, isConfigured } from './env';

export type Sql = postgres.Sql;

let client: Sql | null = null;

/**
 * The shared connection, or `null` when no database is configured.
 *
 * @example
 * const sql = db();
 * if (!sql) return json({ saved: false, reason: 'no-database' });
 */
export function db(): Sql | null {
	if (!isConfigured.database) return null;
	client ??= postgres(config.databaseUrl, {
		// Serverless: many short-lived instances, each needing very few
		// connections. A large pool per instance exhausts the server's limit.
		max: 3,
		idle_timeout: 20,
		connect_timeout: 10,
		// Hosted Postgres requires TLS; `prepare: false` is needed behind the
		// transaction-mode poolers that Supabase and Neon put in front of it.
		ssl: 'require',
		prepare: false,
		// A statement that hangs would hold a serverless function open until
		// the platform kills it, and the caller would see a timeout with no
		// error to log.
		connection: { statement_timeout: 10_000 }
	});
	return client;
}

/** Closes the connection. For tests and graceful shutdown only. */
export async function closeDb(): Promise<void> {
	if (!client) return;
	const closing = client;
	client = null;
	await closing.end({ timeout: 5 });
}
