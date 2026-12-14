/**
 * Applies db/schema.sql to the database in DATABASE_URL.
 *
 *   npm run db:setup
 *
 * The schema is idempotent — every statement is CREATE/ALTER ... IF NOT
 * EXISTS — so running it again on a live database is safe and is how a
 * schema change is rolled out. It never drops anything, so it cannot take
 * data with it.
 *
 * Deliberately a plain script rather than a migration framework: there is one
 * schema file and one environment. A framework would add a dependency, a
 * migrations table and a lock file to manage, for a project that has never
 * needed to roll anything back.
 */

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import postgres from 'postgres';

const here = dirname(fileURLToPath(import.meta.url));
const schemaPath = join(here, '..', 'db', 'schema.sql');

/** Hides the password, so a pasted log never carries the credentials. */
function describe(url) {
	try {
		const parsed = new URL(url);
		return `${parsed.host}${parsed.pathname}`;
	} catch {
		return '(unlesbare DATABASE_URL)';
	}
}

const url = process.env.DATABASE_URL;
if (!url) {
	console.error(
		'DATABASE_URL ist nicht gesetzt.\n\n' +
			'Lokal:  in .env.local eintragen\n' +
			'Vercel: vercel env pull .env.local  (oder die Variable im Dashboard setzen)\n'
	);
	process.exit(1);
}

const schema = await readFile(schemaPath, 'utf8');
console.log(`Schema wird eingespielt nach ${describe(url)} …`);

const sql = postgres(url, { ssl: 'require', max: 1, connect_timeout: 15 });

try {
	// One transaction: a half-applied schema is worse than none, and the
	// whole file is small enough that there is no reason to split it.
	await sql.begin((tx) => [tx.unsafe(schema)]);

	const tables = await sql`
		SELECT table_name FROM information_schema.tables
		WHERE table_schema = 'public' ORDER BY table_name
	`;
	console.log('\nFertig. Tabellen:');
	for (const row of tables) console.log(`  · ${row.table_name}`);
} catch (error) {
	console.error('\nFehlgeschlagen — es wurde nichts geändert.\n');
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 1;
} finally {
	await sql.end({ timeout: 5 });
}
