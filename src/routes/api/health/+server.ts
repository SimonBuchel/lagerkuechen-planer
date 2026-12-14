import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { config, isConfigured } from '$lib/server/env';
import { db } from '$lib/server/db';

/**
 * What this deployment can actually do.
 *
 * Booleans only, never a value: which integrations are wired is operational
 * information an operator needs after setting an environment variable, and
 * a connection string or a key is not. `database` reports a real round trip
 * rather than "the variable is set", because a typo in a connection string
 * looks exactly like a correct one until something queries it.
 */
export const GET: RequestHandler = async () => {
	const checks = {
		auth: isConfigured.auth,
		mail: isConfigured.mail,
		payments: isConfigured.payments,
		webhooks: isConfigured.webhooks,
		ai: isConfigured.ai,
		ecampOauth: isConfigured.ecampOauth
	};

	let database: 'ok' | 'not-configured' | 'unreachable' | 'no-schema' = 'not-configured';
	const sql = db();
	if (sql) {
		try {
			const rows = await sql<{ present: boolean }[]>`
				SELECT EXISTS (
					SELECT 1 FROM information_schema.tables
					WHERE table_schema = 'public' AND table_name = 'camps'
				) AS present
			`;
			database = rows[0]?.present ? 'ok' : 'no-schema';
		} catch {
			// The reason is deliberately not returned: a connection error
			// quotes the host and sometimes the user.
			database = 'unreachable';
		}
	}

	// The base URL is reported because getting it wrong is invisible
	// otherwise: links still get built, they just point somewhere nobody can
	// reach. It is public by nature -- it is in every link already.
	const baseUrl = config.baseUrl;
	const ready = checks.auth && database === 'ok' && !baseUrl.includes('localhost');
	return json({ ready, database, baseUrl, ...checks }, { status: ready ? 200 : 503 });
};
