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
 *
 * Two ways in, tried in order:
 *
 *  1. Postgres on port 5432, the normal one.
 *  2. Neon's SQL-over-HTTPS endpoint, on 443.
 *
 * The second exists because many corporate networks drop or reset outbound
 * 5432 — on the machine this was written on, the TCP connection opened in
 * 40 ms and was then reset mid-handshake, every time, which looks like a
 * database problem and is not one. Port 443 is open everywhere, so the
 * fallback turns "I cannot set up the database from here" into a non-event.
 * It is used only for this one-off setup; the app itself always speaks
 * Postgres.
 */

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import postgres from 'postgres';

const here = dirname(fileURLToPath(import.meta.url));
const schemaPath = join(here, '..', 'db', 'schema.sql');

const LIST_TABLES = `SELECT table_name FROM information_schema.tables
	WHERE table_schema = 'public' ORDER BY table_name`;

/** Hides the password, so a pasted log never carries the credentials. */
function describe(url) {
	try {
		const parsed = new URL(url);
		return `${parsed.host}${parsed.pathname}`;
	} catch {
		return '(unlesbare DATABASE_URL)';
	}
}

/** Whether this looks like a Neon host, which is what offers SQL over HTTPS. */
function isNeon(url) {
	try {
		return new URL(url).hostname.endsWith('.neon.tech');
	} catch {
		return false;
	}
}

/**
 * Splits SQL into statements on top-level semicolons.
 *
 * Only correct because this one file is: no dollar-quoted bodies, no
 * semicolons inside identifiers. Single quotes and both comment styles are
 * handled; anything beyond that belongs to a parser, not to a setup script.
 * A guard below refuses the file if it ever grows a `$$` block.
 */
function splitStatements(sql) {
	const statements = [];
	let current = '';
	let inSingle = false;
	let inLineComment = false;
	let inBlockComment = false;

	for (let i = 0; i < sql.length; i++) {
		const char = sql[i];
		const next = sql[i + 1];

		if (inLineComment) {
			if (char === '\n') inLineComment = false;
			current += char;
			continue;
		}
		if (inBlockComment) {
			if (char === '*' && next === '/') {
				inBlockComment = false;
				current += '*/';
				i++;
				continue;
			}
			current += char;
			continue;
		}
		if (!inSingle && char === '-' && next === '-') {
			inLineComment = true;
			current += '--';
			i++;
			continue;
		}
		if (!inSingle && char === '/' && next === '*') {
			inBlockComment = true;
			current += '/*';
			i++;
			continue;
		}
		if (char === "'") {
			// '' inside a literal is an escaped quote, not the end of one.
			if (inSingle && next === "'") {
				current += "''";
				i++;
				continue;
			}
			inSingle = !inSingle;
			current += char;
			continue;
		}
		if (char === ';' && !inSingle) {
			statements.push(current);
			current = '';
			continue;
		}
		current += char;
	}
	statements.push(current);

	// Drop anything that is only comments and whitespace: Postgres rejects a
	// statement with nothing in it. The trailing text after the last semicolon
	// is usually exactly that.
	return statements
		.map((statement) => statement.trim())
		.filter(
			(statement) =>
				statement
					.replace(/--[^\n]*/g, '')
					.replace(/\/\*[\s\S]*?\*\//g, '')
					.trim().length > 0
		);
}

/** Runs the statements through Neon's HTTPS endpoint, in one transaction. */
async function applyOverHttps(url, statements) {
	const host = new URL(url).hostname;
	const response = await fetch(`https://${host}/sql`, {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			'Neon-Connection-String': url,
			// Without this the endpoint runs each query on its own; the schema
			// has to go in as one unit or not at all.
			'Neon-Batch-Isolation-Level': 'ReadCommitted'
		},
		body: JSON.stringify({ queries: statements.map((query) => ({ query, params: [] })) })
	});
	if (!response.ok) {
		const text = await response.text();
		throw new Error(`HTTPS ${response.status}: ${text.slice(0, 400)}`);
	}
	return response.json();
}

/** Asks the HTTPS endpoint a single question. */
async function queryOverHttps(url, query) {
	const host = new URL(url).hostname;
	const response = await fetch(`https://${host}/sql`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', 'Neon-Connection-String': url },
		body: JSON.stringify({ query, params: [] })
	});
	if (!response.ok) throw new Error(`HTTPS ${response.status}`);
	const body = await response.json();
	return body.rows ?? [];
}

function report(tables) {
	console.log('\nFertig. Tabellen:');
	for (const row of tables) console.log(`  · ${row.table_name}`);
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
if (schema.includes('$$')) {
	console.error(
		'Das Schema enthält jetzt einen $$-Block. Der Statement-Splitter des\n' +
			'HTTPS-Rückfallwegs kann das nicht und würde ihn zerschneiden.\n' +
			'Entweder den Splitter erweitern oder den Rückfallweg entfernen.\n'
	);
	process.exit(1);
}

console.log(`Schema wird eingespielt nach ${describe(url)} …`);

const sql = postgres(url, { ssl: 'require', max: 1, connect_timeout: 15 });
let done = false;

try {
	// One transaction: a half-applied schema is worse than none, and the
	// whole file is small enough that there is no reason to split it.
	await sql.begin((tx) => [tx.unsafe(schema)]);
	report(await sql.unsafe(LIST_TABLES));
	done = true;
} catch (error) {
	const message = error instanceof Error ? error.message : String(error);
	const looksLikeNetwork = /CONNECT_TIMEOUT|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EHOSTUNREACH/.test(
		error?.code ?? message
	);

	if (!looksLikeNetwork || !isNeon(url)) {
		console.error('\nFehlgeschlagen — es wurde nichts geändert.\n');
		console.error(message);
		process.exitCode = 1;
	} else {
		console.log(`\nPort 5432 ist nicht erreichbar (${error?.code ?? 'Netzwerkfehler'}).`);
		console.log('Zweiter Versuch über Neons HTTPS-Endpunkt auf Port 443 …');
		try {
			const statements = splitStatements(schema);
			await applyOverHttps(url, statements);
			report(await queryOverHttps(url, LIST_TABLES));
			console.log(`\n(${statements.length} Statements über HTTPS eingespielt.)`);
			done = true;
		} catch (httpError) {
			console.error('\nAuch über HTTPS fehlgeschlagen — es wurde nichts geändert.\n');
			console.error(httpError instanceof Error ? httpError.message : httpError);
			process.exitCode = 1;
		}
	}
} finally {
	await sql.end({ timeout: 5 });
	if (!done) process.exitCode = 1;
}
