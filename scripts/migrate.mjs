/**
 * Applies `db/schema.sql` to the database in `DATABASE_URL`.
 *
 * The schema is written to be run again and again: every statement is
 * `CREATE … IF NOT EXISTS` or `ALTER TABLE … ADD COLUMN IF NOT EXISTS`, and
 * nothing in it drops or rewrites data. That is deliberate — a migration you
 * are afraid to run twice is one nobody runs at all.
 *
 *   DATABASE_URL="postgresql://…" npm run db:migrate
 *
 * Prints the tables before and after, so «hat es etwas getan?» is answered
 * by the output rather than by hope.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import postgres from 'postgres';

const url = process.env.DATABASE_URL;
if (!url) {
	console.error('DATABASE_URL fehlt. Beispiel:');
	console.error('  DATABASE_URL="postgresql://…" npm run db:migrate');
	process.exit(1);
}

const here = dirname(fileURLToPath(import.meta.url));
const schema = readFileSync(join(here, '..', 'db', 'schema.sql'), 'utf8');

// The same options the app connects with, so a connection that works here
// works there — and one that fails here would have failed there too.
const sql = postgres(url, {
	max: 1,
	ssl: 'require',
	prepare: false,
	connect_timeout: 15
});

const tables = () => sql`
	SELECT table_name FROM information_schema.tables
	WHERE table_schema = 'public' ORDER BY table_name
`;

try {
	const before = await tables();
	console.log('Tabellen vorher: ', before.map((r) => r.table_name).join(', ') || '(keine)');

	await sql.unsafe(schema);

	const after = await tables();
	console.log('Tabellen nachher:', after.map((r) => r.table_name).join(', '));
	console.log('Schema angewendet.');
} catch (err) {
	console.error('Fehlgeschlagen:', err instanceof Error ? err.message : String(err));
	process.exitCode = 1;
} finally {
	await sql.end();
}
