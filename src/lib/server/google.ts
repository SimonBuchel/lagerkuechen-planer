/**
 * "Sign in with Google" (OpenID Connect).
 *
 * The authorization-code flow with PKCE, the same shape as the eCamp client
 * in lib/ecamp/oauth.ts. Google's endpoints are fixed and documented, so
 * they are written out rather than discovered: one fewer network call on a
 * path a person is waiting on, and one fewer thing to fail.
 *
 * Only `openid email` is requested. The app needs to know who somebody is
 * and where to reach them; their name, picture and contacts are none of its
 * business, and Kapitel 8 keeps no real names anyway.
 */

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { config, isConfigured } from './env';
import type { GoogleIdentity } from './credentials';

/**
 * Where the PKCE verifier and the state wait for the browser to come back.
 *
 * They live here rather than in the route because a +server.ts may only
 * export HTTP verbs -- SvelteKit rejects the module outright otherwise.
 */
export const STATE_COOKIE = 'lk_g_state';
export const VERIFIER_COOKIE = 'lk_g_verifier';

/** Long enough to sign in, short enough not to linger. */
export const OAUTH_TTL_SECONDS = 600;

const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';

/** Google's own id for this app's sign-in page. */
export function redirectUri(): string {
	return `${config.baseUrl.replace(/\/+$/, '')}/auth/google/callback`;
}

function base64url(buffer: Buffer): string {
	return buffer.toString('base64url');
}

/** A PKCE verifier and its S256 challenge (RFC 7636). */
export function createPkcePair(): { verifier: string; challenge: string } {
	// 32 random bytes is 43 base64url characters, the length RFC 7636 asks for.
	const verifier = base64url(randomBytes(32));
	const challenge = base64url(createHash('sha256').update(verifier).digest());
	return { verifier, challenge };
}

/** An unguessable value, for the state parameter. */
export function randomState(): string {
	return base64url(randomBytes(32));
}

/**
 * Where to send the browser to sign in.
 *
 * `prompt=select_account` because a leader may well have a private and a
 * club account in the same browser, and silently reusing whichever Google
 * saw last is how somebody ends up planning under the wrong one.
 */
export function authorizationUrl(options: {
	state: string;
	challenge: string;
	loginHint?: string;
}): string {
	const url = new URL(AUTH_ENDPOINT);
	url.searchParams.set('client_id', config.googleClientId);
	url.searchParams.set('redirect_uri', redirectUri());
	url.searchParams.set('response_type', 'code');
	url.searchParams.set('scope', 'openid email');
	url.searchParams.set('state', options.state);
	url.searchParams.set('code_challenge', options.challenge);
	url.searchParams.set('code_challenge_method', 'S256');
	url.searchParams.set('prompt', 'select_account');
	if (options.loginHint) url.searchParams.set('login_hint', options.loginHint);
	return url.toString();
}

export type CallbackResult =
	{ ok: true; code: string } | { ok: false; reason: 'denied' | 'state-mismatch' | 'no-code' };

/**
 * Reads the callback, checking `state` before anything else.
 *
 * The comparison is constant-time. State is not a secret in the way a token
 * is, but comparing it with `!==` leaks it character by character to anyone
 * who can time the response, and that is the whole defence against a forged
 * callback.
 */
export function readCallback(url: URL, expectedState: string): CallbackResult {
	const state = url.searchParams.get('state') ?? '';
	const a = Buffer.from(state);
	const b = Buffer.from(expectedState);
	if (a.length !== b.length || !timingSafeEqual(a, b)) {
		return { ok: false, reason: 'state-mismatch' };
	}
	// Checked after state: an `error` on a forged callback is not ours to act on.
	if (url.searchParams.get('error')) return { ok: false, reason: 'denied' };
	const code = url.searchParams.get('code');
	return code ? { ok: true, code } : { ok: false, reason: 'no-code' };
}

/** What `sub`, `email` and `email_verified` look like in Google's id token. */
interface IdTokenClaims {
	sub?: unknown;
	email?: unknown;
	email_verified?: unknown;
	aud?: unknown;
	iss?: unknown;
	exp?: unknown;
}

/**
 * Reads the claims out of an id token without verifying its signature.
 *
 * Safe here, and only here: the token came back over TLS from Google's token
 * endpoint in direct response to our own request, which is the one case the
 * OpenID Connect spec allows skipping signature validation. A token that
 * arrived any other way must never be read with this.
 */
function readIdToken(idToken: string): IdTokenClaims | null {
	const parts = idToken.split('.');
	if (parts.length !== 3) return null;
	try {
		const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
		return typeof claims === 'object' && claims !== null ? (claims as IdTokenClaims) : null;
	} catch {
		return null;
	}
}

export type ExchangeResult =
	| { ok: true; identity: GoogleIdentity }
	| { ok: false; reason: 'exchange-failed' | 'bad-token' | 'not-configured' };

/**
 * Trades the authorization code for an identity.
 *
 * The audience is checked against this app's own client id: a token minted
 * for a different application is not evidence about anyone here.
 */
export async function exchangeCode(
	code: string,
	verifier: string,
	fetchImpl: typeof fetch = fetch
): Promise<ExchangeResult> {
	if (!isConfigured.google) return { ok: false, reason: 'not-configured' };

	let response: Response;
	try {
		response = await fetchImpl(TOKEN_ENDPOINT, {
			method: 'POST',
			headers: { 'content-type': 'application/x-www-form-urlencoded' },
			body: new URLSearchParams({
				code,
				client_id: config.googleClientId,
				client_secret: config.googleClientSecret,
				redirect_uri: redirectUri(),
				grant_type: 'authorization_code',
				code_verifier: verifier
			})
		});
	} catch {
		return { ok: false, reason: 'exchange-failed' };
	}
	if (!response.ok) return { ok: false, reason: 'exchange-failed' };

	let body: { id_token?: unknown };
	try {
		body = await response.json();
	} catch {
		return { ok: false, reason: 'bad-token' };
	}
	if (typeof body.id_token !== 'string') return { ok: false, reason: 'bad-token' };

	const claims = readIdToken(body.id_token);
	if (!claims) return { ok: false, reason: 'bad-token' };

	const audience = Array.isArray(claims.aud) ? claims.aud[0] : claims.aud;
	if (audience !== config.googleClientId) return { ok: false, reason: 'bad-token' };
	if (claims.iss !== 'https://accounts.google.com' && claims.iss !== 'accounts.google.com') {
		return { ok: false, reason: 'bad-token' };
	}
	if (typeof claims.sub !== 'string' || typeof claims.email !== 'string') {
		return { ok: false, reason: 'bad-token' };
	}

	return {
		ok: true,
		identity: {
			sub: claims.sub,
			email: claims.email,
			// Google sends this as a boolean or as the string "true".
			emailVerified: claims.email_verified === true || claims.email_verified === 'true'
		}
	};
}
