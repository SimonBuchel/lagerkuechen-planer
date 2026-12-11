/**
 * OAuth 2.0 Authorization Code flow with PKCE for eCamp (Keycloak).
 *
 * This is the authentication path eCamp is opening to third parties: their
 * proof of concept registers third-party apps as **public clients** (no client
 * secret) with `pkce.code.challenge.method: S256` required and the password
 * grant (`directAccessGrants`) switched off. PKCE is therefore not optional
 * hardening here — it is the only thing standing between an intercepted
 * authorization code and someone else's camp data.
 *
 * Isomorphic and dependency-free: Web Crypto and `fetch` only, so this module
 * runs unchanged in a browser, in Node and on an edge runtime.
 *
 * ## Why this app runs the flow on the server
 *
 * eCamp's demo is a single-page app that keeps the access token in
 * `sessionStorage`. That is the simplest thing that works, but it puts a token
 * for somebody's camp data where any script on the page can read it. Here the
 * code exchange happens on the server and the token never reaches the browser;
 * what the browser gets is an httpOnly cookie. A public client without a
 * secret is still the correct registration — PKCE, not a secret, is what
 * proves the exchange belongs to the request that started it.
 *
 * @see https://github.com/ecamp/ecamp3/issues/9753
 * @see https://datatracker.ietf.org/doc/html/rfc7636 (PKCE)
 */

import { EcampError } from './errors';

/** Everything needed to talk to one eCamp/Keycloak deployment. */
export interface OAuthConfig {
	/**
	 * The OIDC issuer, e.g. `https://app.ecamp3.ch/keycloak/realms/ecamp`.
	 * Endpoints are discovered from it; see {@link discoverEndpoints}.
	 */
	issuer: string;
	/** The client id eCamp registered for this app. */
	clientId: string;
	/** Must match a redirect URI registered on that client, exactly. */
	redirectUri: string;
	/** Defaults to `openid ecamp-api`. */
	scope?: string;
}

/** The token and authorization endpoints of the provider. */
export interface OAuthEndpoints {
	authorization: string;
	token: string;
	/** Present when the provider advertises it. */
	endSession?: string;
}

/** A PKCE verifier and the challenge derived from it. */
export interface PkcePair {
	/** Secret. Stays on the server; never goes in a URL. */
	verifier: string;
	/** `S256(verifier)`, safe to put in the authorization URL. */
	challenge: string;
}

/** What the token endpoint returns. */
export interface TokenSet {
	accessToken: string;
	refreshToken?: string;
	/** Seconds the access token is valid, as reported by the provider. */
	expiresIn?: number;
	tokenType: string;
	scope?: string;
}

const DEFAULT_SCOPE = 'openid ecamp-api';

/** Keycloak's fixed endpoint layout, used when discovery is unavailable. */
function keycloakDefaults(issuer: string): OAuthEndpoints {
	const base = issuer.replace(/\/+$/, '');
	return {
		authorization: `${base}/protocol/openid-connect/auth`,
		token: `${base}/protocol/openid-connect/token`,
		endSession: `${base}/protocol/openid-connect/logout`
	};
}

// ---------------------------------------------------------------------------
// encoding helpers
// ---------------------------------------------------------------------------

/** RFC 4648 §5 base64url, without padding. */
export function base64url(bytes: Uint8Array): string {
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Cryptographically random base64url string of `byteLength` random bytes. */
export function randomToken(byteLength = 32): string {
	const bytes = new Uint8Array(byteLength);
	crypto.getRandomValues(bytes);
	return base64url(bytes);
}

// ---------------------------------------------------------------------------
// PKCE
// ---------------------------------------------------------------------------

/**
 * Creates a PKCE verifier/challenge pair.
 *
 * 32 random bytes become a 43-character verifier, the shortest RFC 7636
 * allows, with 256 bits of entropy behind it.
 */
export async function createPkcePair(): Promise<PkcePair> {
	const verifier = randomToken(32);
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
	return { verifier, challenge: base64url(new Uint8Array(digest)) };
}

// ---------------------------------------------------------------------------
// discovery
// ---------------------------------------------------------------------------

function readString(source: Record<string, unknown>, key: string): string | undefined {
	const value = source[key];
	return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/**
 * Reads the provider's endpoints from its OIDC discovery document, falling
 * back to Keycloak's fixed paths.
 *
 * Discovery is the standard mechanism and costs one cached request; the
 * fallback means a provider that does not serve the document (or a network
 * blip at startup) does not take the integration down. Mirrors how the REST
 * client resolves its resource links.
 */
export async function discoverEndpoints(
	issuer: string,
	fetchImpl: typeof fetch = fetch
): Promise<OAuthEndpoints> {
	const fallback = keycloakDefaults(issuer);
	const url = `${issuer.replace(/\/+$/, '')}/.well-known/openid-configuration`;
	try {
		const response = await fetchImpl(url, { headers: { Accept: 'application/json' } });
		if (!response.ok) return fallback;
		const doc: unknown = await response.json();
		if (typeof doc !== 'object' || doc === null) return fallback;
		const record = doc as Record<string, unknown>;
		return {
			authorization: readString(record, 'authorization_endpoint') ?? fallback.authorization,
			token: readString(record, 'token_endpoint') ?? fallback.token,
			endSession: readString(record, 'end_session_endpoint') ?? fallback.endSession
		};
	} catch {
		return fallback;
	}
}

// ---------------------------------------------------------------------------
// step 1 — send the user to the provider
// ---------------------------------------------------------------------------

/** Options for {@link authorizationUrl}. */
export interface AuthorizationOptions {
	/** Opaque value echoed back, to tie the callback to this request. */
	state: string;
	/** The PKCE challenge from {@link createPkcePair}. */
	challenge: string;
	/**
	 * Skips Keycloak's own login page and goes straight to an identity
	 * provider, e.g. `pbsmidata`. Keycloak extension, not part of OIDC.
	 */
	idpHint?: string;
	/**
	 * Preferred UI language(s), e.g. `fr`. OIDC-standard. Keycloak's own
	 * `kc_locale` is ignored on this first request, so this is the parameter
	 * that actually works from a cold start.
	 */
	uiLocales?: string;
}

/** Builds the URL the user is sent to in order to grant access. */
export function authorizationUrl(
	config: OAuthConfig,
	endpoints: OAuthEndpoints,
	options: AuthorizationOptions
): string {
	const params = new URLSearchParams({
		client_id: config.clientId,
		response_type: 'code',
		scope: config.scope ?? DEFAULT_SCOPE,
		redirect_uri: config.redirectUri,
		state: options.state,
		code_challenge: options.challenge,
		code_challenge_method: 'S256'
	});
	if (options.idpHint) params.set('kc_idp_hint', options.idpHint);
	if (options.uiLocales) params.set('ui_locales', options.uiLocales);
	return `${endpoints.authorization}?${params}`;
}

// ---------------------------------------------------------------------------
// step 2 — read what came back
// ---------------------------------------------------------------------------

/**
 * Validates the provider's redirect back to us.
 *
 * @param expectedState the state we stored when starting the flow
 * @throws EcampError `oauth_state_mismatch` when the state is absent or
 *   different — that means this callback does not belong to the flow this
 *   browser started, which is what a CSRF attempt looks like (and also what a
 *   stale tab looks like; both must be rejected).
 * @throws EcampError `oauth_failed` when the provider reported an error.
 */
export function readCallback(url: URL, expectedState: string): { code: string } {
	const error = url.searchParams.get('error');
	if (error) {
		const detail = url.searchParams.get('error_description') ?? '';
		throw new EcampError('oauth_failed', `Provider returned "${error}". ${detail}`.trim());
	}

	const state = url.searchParams.get('state');
	if (!expectedState || !state || state !== expectedState) {
		throw new EcampError('oauth_state_mismatch', 'Callback state did not match the stored state.');
	}

	const code = url.searchParams.get('code');
	if (!code) throw new EcampError('oauth_failed', 'Callback carried neither a code nor an error.');
	return { code };
}

// ---------------------------------------------------------------------------
// step 3 — trade the code for a token
// ---------------------------------------------------------------------------

function toTokenSet(payload: unknown): TokenSet {
	if (typeof payload !== 'object' || payload === null) {
		throw new EcampError('unexpected_response', 'Token endpoint did not return an object.');
	}
	const record = payload as Record<string, unknown>;
	const accessToken = readString(record, 'access_token');
	if (!accessToken) {
		throw new EcampError('unexpected_response', 'Token response carried no access_token.');
	}
	const expiresIn = record.expires_in;
	return {
		accessToken,
		refreshToken: readString(record, 'refresh_token'),
		expiresIn: typeof expiresIn === 'number' ? expiresIn : undefined,
		tokenType: readString(record, 'token_type') ?? 'Bearer',
		scope: readString(record, 'scope')
	};
}

async function postToTokenEndpoint(
	endpoints: OAuthEndpoints,
	body: URLSearchParams,
	fetchImpl: typeof fetch
): Promise<TokenSet> {
	let response: Response;
	try {
		response = await fetchImpl(endpoints.token, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/x-www-form-urlencoded',
				Accept: 'application/json'
			},
			body
		});
	} catch {
		throw new EcampError('unreachable', 'Token endpoint could not be reached.');
	}

	if (!response.ok) {
		// The body may name the reason (invalid_grant, invalid_client, …). It is
		// safe to log but never contains a token.
		const detail = await response.text().catch(() => '');
		throw new EcampError(
			response.status === 400 || response.status === 401 ? 'oauth_failed' : 'server_error',
			`Token endpoint answered ${response.status}. ${detail.slice(0, 300)}`.trim(),
			response.status
		);
	}

	return toTokenSet(await response.json().catch(() => null));
}

/** Exchanges an authorization code for tokens, proving possession via PKCE. */
export async function exchangeCode(
	config: OAuthConfig,
	endpoints: OAuthEndpoints,
	params: { code: string; verifier: string },
	fetchImpl: typeof fetch = fetch
): Promise<TokenSet> {
	return postToTokenEndpoint(
		endpoints,
		new URLSearchParams({
			grant_type: 'authorization_code',
			client_id: config.clientId,
			code: params.code,
			redirect_uri: config.redirectUri,
			code_verifier: params.verifier
		}),
		fetchImpl
	);
}

/** Trades a refresh token for a fresh access token. */
export async function refreshTokens(
	config: OAuthConfig,
	endpoints: OAuthEndpoints,
	refreshToken: string,
	fetchImpl: typeof fetch = fetch
): Promise<TokenSet> {
	return postToTokenEndpoint(
		endpoints,
		new URLSearchParams({
			grant_type: 'refresh_token',
			client_id: config.clientId,
			refresh_token: refreshToken
		}),
		fetchImpl
	);
}

// ---------------------------------------------------------------------------
// token inspection
// ---------------------------------------------------------------------------

/**
 * Reads a JWT's payload **without verifying the signature**.
 *
 * Only for values we may act on without trusting, such as the expiry used to
 * decide when to refresh. Never use it to make an authorisation decision: that
 * is the API's job, which does verify.
 */
export function decodeJwtPayload(jwt: string): Record<string, unknown> | null {
	const segment = jwt.split('.')[1];
	if (!segment) return null;
	try {
		const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
		const json = atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, '='));
		const parsed: unknown = JSON.parse(json);
		return typeof parsed === 'object' && parsed !== null
			? (parsed as Record<string, unknown>)
			: null;
	} catch {
		return null;
	}
}

/**
 * When the access token expires, in seconds since the epoch.
 *
 * Prefers the token's own `exp` claim over the `expires_in` the endpoint
 * reported, because `expires_in` is relative to a moment we can only guess at.
 */
export function tokenExpiry(tokens: TokenSet, now = Date.now()): number | null {
	const claims = decodeJwtPayload(tokens.accessToken);
	const exp = claims?.exp;
	if (typeof exp === 'number') return exp;
	if (typeof tokens.expiresIn === 'number') return Math.floor(now / 1000) + tokens.expiresIn;
	return null;
}

/**
 * Whether the token should be refreshed.
 *
 * `skewSeconds` renews slightly early, so a token cannot expire in flight
 * between our check and eCamp receiving the request.
 */
export function needsRefresh(tokens: TokenSet, now = Date.now(), skewSeconds = 30): boolean {
	const expiry = tokenExpiry(tokens, now);
	if (expiry === null) return false;
	return expiry - skewSeconds <= Math.floor(now / 1000);
}
