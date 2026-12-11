/**
 * The eCamp session this app keeps for a signed-in user, plus the guards and
 * error mapping its routes share.
 *
 * The session lives entirely in one sealed cookie — there is no server-side
 * session store. That keeps the deployment stateless, and it means a token for
 * somebody's camp data is never written to a database we would then have to
 * protect and eventually delete.
 *
 * (Underscore-prefixed so SvelteKit treats it as a plain module, not a route.)
 */

import { json, type Cookies } from '@sveltejs/kit';
import type { EcampAuth, EcampJwt } from '$lib/ecamp/client';
import { EcampError, isEcampError } from '$lib/ecamp/errors';
import {
	discoverEndpoints,
	needsRefresh,
	refreshTokens,
	tokenExpiry,
	type TokenSet
} from '$lib/ecamp/oauth';
import { config, isConfigured, oauthConfig } from '$lib/server/env';
import { seal, unseal } from '$lib/server/sealed';
import { messageFor } from './_messages';

export const SESSION_COOKIE = 'ecamp_session';

/** Hard ceiling on how long we keep a session, whatever the token says. */
const MAX_SESSION_SECONDS = 12 * 3600;
const MIN_SESSION_SECONDS = 300;

/**
 * What we store for a signed-in user.
 *
 * A discriminated union so the legacy password path can be deleted in one
 * piece once OAuth is live: remove the `legacy` arm and the compiler lists
 * every place that still depends on it.
 */
export type EcampSession = { kind: 'oauth'; tokens: TokenSet } | { kind: 'legacy'; jwt: EcampJwt };

/** Translates a session into the headers the REST client needs. */
export function authFor(session: EcampSession): EcampAuth {
	return session.kind === 'oauth'
		? { kind: 'bearer', accessToken: session.tokens.accessToken }
		: { kind: 'cookie', jwt: session.jwt };
}

// ---------------------------------------------------------------------------
// feature guards
// ---------------------------------------------------------------------------

/**
 * The direct eCamp import is off unless the operator enables it
 * (`ECAMP_DIRECT_IMPORT=1`). Hiding the card in the UI is not enough: without
 * this guard the routes stay reachable, and the legacy login would forward any
 * credentials anyone posts to eCamp — an open password-guessing proxy against
 * someone else's service.
 *
 * Returns a 404 (not a 503) so a disabled feature is indistinguishable from a
 * route that does not exist.
 *
 * @returns the response to send, or `null` when the feature is enabled.
 */
export function ecampDisabled(): Response | null {
	if (isConfigured.ecamp) return null;
	return json({ error: 'Nicht gefunden.' }, { status: 404 });
}

/**
 * The OAuth routes additionally need a registered client id. Until eCamp
 * issues one there is nothing to talk to, so those routes stay absent too.
 */
export function oauthDisabled(): Response | null {
	if (isConfigured.ecampOauth) return null;
	return json({ error: 'Nicht gefunden.' }, { status: 404 });
}

// ---------------------------------------------------------------------------
// reading and writing the cookie
// ---------------------------------------------------------------------------

/** How long the cookie should live, given the token's own expiry. */
function cookieLifetime(session: EcampSession): number {
	const expiry =
		session.kind === 'oauth' ? tokenExpiry(session.tokens) : jwtExpirySeconds(session.jwt.hp);
	if (expiry === null) return 3600;
	const remaining = expiry - Math.floor(Date.now() / 1000);
	return Math.min(MAX_SESSION_SECONDS, Math.max(MIN_SESSION_SECONDS, remaining));
}

/** `exp` of the legacy header+payload cookie, without verifying it. */
function jwtExpirySeconds(headerPayload: string): number | null {
	const segment = headerPayload.split('.')[1];
	if (!segment) return null;
	try {
		const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
		const claims: unknown = JSON.parse(atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, '=')));
		const exp = (claims as { exp?: unknown })?.exp;
		return typeof exp === 'number' ? exp : null;
	} catch {
		return null;
	}
}

export async function readSession(cookies: Cookies): Promise<EcampSession | null> {
	const session = await unseal<EcampSession>(cookies.get(SESSION_COOKIE), config.authSecret);
	if (!session || typeof session !== 'object') return null;
	if (session.kind === 'oauth') return session.tokens?.accessToken ? session : null;
	if (session.kind === 'legacy') return session.jwt?.hp ? session : null;
	return null;
}

export async function writeSession(cookies: Cookies, session: EcampSession): Promise<void> {
	cookies.set(SESSION_COOKIE, await seal(session, config.authSecret), {
		path: '/',
		httpOnly: true,
		sameSite: 'lax', // 'lax' so the OAuth provider's redirect back to us carries it
		secure: true,
		maxAge: cookieLifetime(session)
	});
}

export function clearSession(cookies: Cookies): void {
	cookies.delete(SESSION_COOKIE, { path: '/' });
}

// ---------------------------------------------------------------------------
// using a session
// ---------------------------------------------------------------------------

/**
 * Returns credentials for an API call, renewing them first when the access
 * token is about to expire.
 *
 * Refreshing here rather than at each call site means a long import cannot
 * fail halfway through because the token aged out mid-request.
 *
 * @throws EcampError `unauthenticated` when there is no usable session.
 */
export async function requireAuth(cookies: Cookies, fetchImpl: typeof fetch): Promise<EcampAuth> {
	const session = await readSession(cookies);
	if (!session) throw new EcampError('unauthenticated', 'No eCamp session cookie.');
	if (session.kind !== 'oauth') return authFor(session);

	if (!needsRefresh(session.tokens) || !session.tokens.refreshToken) {
		return authFor(session);
	}

	const oauth = oauthConfig();
	const endpoints = await discoverEndpoints(oauth.issuer, fetchImpl);
	const refreshed = await refreshTokens(oauth, endpoints, session.tokens.refreshToken, fetchImpl);
	// Keycloak may omit the refresh token on renewal; keep the one we have.
	const tokens: TokenSet = {
		...refreshed,
		refreshToken: refreshed.refreshToken ?? session.tokens.refreshToken
	};
	await writeSession(cookies, { kind: 'oauth', tokens });
	return { kind: 'bearer', accessToken: tokens.accessToken };
}

// ---------------------------------------------------------------------------
// errors
// ---------------------------------------------------------------------------

/**
 * Maps a thrown value to a response.
 *
 * The user sees a translated sentence chosen from the error's code; the
 * developer-facing message goes to the log and never to the client, because it
 * can name internal URLs.
 */
export function errorResponse(err: unknown, cookies: Cookies, locale = 'de'): Response {
	if (isEcampError(err)) {
		if (err.code === 'unauthenticated') clearSession(cookies);
		if (err.code !== 'unauthenticated') console.error(`[ecamp] ${err.code}: ${err.message}`);
		return json({ error: messageFor(err.code, locale), code: err.code }, { status: err.status });
	}
	console.error('[ecamp] unexpected error:', err);
	return json({ error: messageFor('server_error', locale), code: 'server_error' }, { status: 500 });
}
