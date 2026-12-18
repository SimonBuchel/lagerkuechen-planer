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
 *
 * Two ways in. Normally the Postgres protocol on 5432, the same as the app.
 * Some networks — a company laptop behind a TLS-inspecting proxy, a guest
 * WLAN — let the TCP connection open and then drop the handshake, and the
 * migration simply times out. Neon also speaks SQL over HTTPS on 443, which
 * such a network does allow, so that is the fallback. Same database, same
 * statements, different pipe.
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
	await sql.end();
} catch (err) {
	await sql.end({ timeout: 1 }).catch(() => {});
	const message = err instanceof Error ? err.message : String(err);
	if (!canFallBack(url, message)) {
		console.error('Fehlgeschlagen:', message);
		process.exit(1);
	}
	console.warn(`Port 5432 nicht erreichbar (${message}). Versuche es über HTTPS.`);
	await viaHttps(url, schema);
}

/** Only for Neon, and only when the pipe failed rather than the SQL. */
function canFallBack(connectionString, message) {
	if (!/neon\.tech/.test(connectionString)) return false;
	return /CONNECT_TIMEOUT|ECONNRESET|ETIMEDOUT|EPIPE|socket/i.test(message);
}

/**
 * The same schema through Neon's SQL-over-HTTPS endpoint.
 *
 * One statement per request — that endpoint takes single statements — so the
 * comments have to go first, or a `;` inside one would split a statement in
 * half.
 */
async function viaHttps(connectionString, schemaText) {
	const host = new URL(connectionString).host;
	const endpoint = `https://${host}/sql`;

	const run = async (query) => {
		const res = await fetch(endpoint, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'Neon-Connection-String': connectionString
			},
			body: JSON.stringify({ query, params: [] })
		});
		const body = await res.json().catch(() => null);
		if (!res.ok) {
			throw new Error(body?.message ?? `HTTP ${res.status}`);
		}
		return body?.rows ?? [];
	};

	const list = async () =>
		(
			await run(
				"SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name"
			)
		)
			.map((r) => r.table_name)
			.join(', ');

	console.log('Tabellen vorher: ', (await list()) || '(keine)');

	const statements = schemaText
		.split('\n')
		.filter((line) => !line.trimStart().startsWith('--'))
		.join('\n')
		.split(';')
		.map((s) => s.trim())
		.filter(Boolean);

	for (const statement of statements) await run(statement);

	console.log('Tabellen nachher:', await list());
	console.log(`Schema angewendet (${statements.length} Statements, über HTTPS).`);
}
