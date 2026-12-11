import { describe, expect, it, vi } from 'vitest';
import { EcampError } from './errors';
import {
	authorizationUrl,
	base64url,
	createPkcePair,
	decodeJwtPayload,
	discoverEndpoints,
	exchangeCode,
	needsRefresh,
	randomToken,
	readCallback,
	refreshTokens,
	tokenExpiry,
	type OAuthConfig,
	type OAuthEndpoints
} from './oauth';

const ISSUER = 'https://app.ecamp3.ch/keycloak/realms/ecamp';

const config: OAuthConfig = {
	issuer: ISSUER,
	clientId: 'lagerkuechen-planer',
	redirectUri: 'https://lagerkuechen-planer.vercel.app/api/ecamp/oauth/callback'
};

const endpoints: OAuthEndpoints = {
	authorization: `${ISSUER}/protocol/openid-connect/auth`,
	token: `${ISSUER}/protocol/openid-connect/token`
};

/** A JWT with the given payload; the signature is irrelevant here. */
function jwt(payload: Record<string, unknown>): string {
	const encode = (obj: unknown) =>
		base64url(new TextEncoder().encode(JSON.stringify(obj))) as string;
	return `${encode({ alg: 'RS256' })}.${encode(payload)}.signature`;
}

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' }
	});
}

describe('base64url', () => {
	it('uses the URL-safe alphabet and drops padding', () => {
		const encoded = base64url(new Uint8Array([251, 255, 190]));
		expect(encoded).not.toMatch(/[+/=]/);
		expect(encoded).toBe('-_--');
	});

	it('encodes an empty array as an empty string', () => {
		expect(base64url(new Uint8Array([]))).toBe('');
	});
});

describe('randomToken', () => {
	it('is URL-safe and does not repeat', () => {
		const tokens = new Set(Array.from({ length: 50 }, () => randomToken()));
		expect(tokens.size).toBe(50);
		for (const token of tokens) expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
	});
});

describe('createPkcePair', () => {
	it('produces a verifier of the length RFC 7636 allows', async () => {
		const { verifier } = await createPkcePair();
		expect(verifier.length).toBeGreaterThanOrEqual(43);
		expect(verifier.length).toBeLessThanOrEqual(128);
		expect(verifier).toMatch(/^[A-Za-z0-9_-]+$/);
	});

	it('derives the challenge as S256 of the verifier', async () => {
		const { verifier, challenge } = await createPkcePair();
		const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
		expect(challenge).toBe(base64url(new Uint8Array(digest)));
	});

	it('never reuses a verifier', async () => {
		const pairs = await Promise.all(Array.from({ length: 20 }, () => createPkcePair()));
		expect(new Set(pairs.map((p) => p.verifier)).size).toBe(20);
	});

	it('does not leak the verifier into the challenge', async () => {
		const { verifier, challenge } = await createPkcePair();
		expect(challenge).not.toContain(verifier);
	});
});

describe('authorizationUrl', () => {
	it('carries the parameters eCamp’s client requires', () => {
		const url = new URL(authorizationUrl(config, endpoints, { state: 'st-1', challenge: 'ch-1' }));
		expect(url.origin + url.pathname).toBe(endpoints.authorization);
		expect(url.searchParams.get('client_id')).toBe('lagerkuechen-planer');
		expect(url.searchParams.get('response_type')).toBe('code');
		expect(url.searchParams.get('code_challenge')).toBe('ch-1');
		expect(url.searchParams.get('code_challenge_method')).toBe('S256');
		expect(url.searchParams.get('state')).toBe('st-1');
		expect(url.searchParams.get('redirect_uri')).toBe(config.redirectUri);
	});

	it('defaults to the scope the PoC grants', () => {
		const url = new URL(authorizationUrl(config, endpoints, { state: 's', challenge: 'c' }));
		expect(url.searchParams.get('scope')).toBe('openid ecamp-api');
	});

	it('never puts the verifier in the URL', async () => {
		const { verifier, challenge } = await createPkcePair();
		const url = authorizationUrl(config, endpoints, { state: 's', challenge });
		expect(url).not.toContain(verifier);
	});

	it('passes the identity-provider hint and UI locale when asked', () => {
		const url = new URL(
			authorizationUrl(config, endpoints, {
				state: 's',
				challenge: 'c',
				idpHint: 'pbsmidata',
				uiLocales: 'fr'
			})
		);
		expect(url.searchParams.get('kc_idp_hint')).toBe('pbsmidata');
		expect(url.searchParams.get('ui_locales')).toBe('fr');
	});

	it('omits the optional parameters otherwise', () => {
		const url = new URL(authorizationUrl(config, endpoints, { state: 's', challenge: 'c' }));
		expect(url.searchParams.has('kc_idp_hint')).toBe(false);
		expect(url.searchParams.has('ui_locales')).toBe(false);
	});
});

describe('readCallback', () => {
	const callback = (query: string) =>
		new URL(`https://lagerkuechen-planer.vercel.app/api/ecamp/oauth/callback${query}`);

	it('returns the code when the state matches', () => {
		expect(readCallback(callback('?code=abc&state=st-1'), 'st-1')).toEqual({ code: 'abc' });
	});

	it('rejects a mismatched state', () => {
		expect(() => readCallback(callback('?code=abc&state=other'), 'st-1')).toThrow(EcampError);
		try {
			readCallback(callback('?code=abc&state=other'), 'st-1');
		} catch (err) {
			expect((err as EcampError).code).toBe('oauth_state_mismatch');
		}
	});

	it('rejects a missing state even when a code is present', () => {
		try {
			readCallback(callback('?code=abc'), 'st-1');
		} catch (err) {
			expect((err as EcampError).code).toBe('oauth_state_mismatch');
		}
	});

	it('rejects a callback when we never started a flow', () => {
		try {
			readCallback(callback('?code=abc&state='), '');
		} catch (err) {
			expect((err as EcampError).code).toBe('oauth_state_mismatch');
		}
	});

	it('surfaces a provider error before checking the state', () => {
		try {
			readCallback(callback('?error=access_denied&error_description=User+said+no'), 'st-1');
		} catch (err) {
			expect((err as EcampError).code).toBe('oauth_failed');
			expect((err as EcampError).message).toContain('access_denied');
		}
	});

	it('rejects a callback with neither code nor error', () => {
		try {
			readCallback(callback('?state=st-1'), 'st-1');
		} catch (err) {
			expect((err as EcampError).code).toBe('oauth_failed');
		}
	});
});

describe('discoverEndpoints', () => {
	it('uses the advertised endpoints', async () => {
		const fetchImpl = vi.fn().mockResolvedValue(
			jsonResponse({
				authorization_endpoint: 'https://example.test/auth',
				token_endpoint: 'https://example.test/token',
				end_session_endpoint: 'https://example.test/logout'
			})
		);
		await expect(discoverEndpoints(ISSUER, fetchImpl)).resolves.toEqual({
			authorization: 'https://example.test/auth',
			token: 'https://example.test/token',
			endSession: 'https://example.test/logout'
		});
		expect(fetchImpl.mock.calls[0][0]).toBe(`${ISSUER}/.well-known/openid-configuration`);
	});

	it("falls back to Keycloak's paths when discovery fails", async () => {
		for (const failing of [
			vi.fn().mockRejectedValue(new Error('offline')),
			vi.fn().mockResolvedValue(new Response('nope', { status: 404 })),
			vi.fn().mockResolvedValue(jsonResponse(null))
		]) {
			await expect(discoverEndpoints(ISSUER, failing)).resolves.toEqual({
				authorization: `${ISSUER}/protocol/openid-connect/auth`,
				token: `${ISSUER}/protocol/openid-connect/token`,
				endSession: `${ISSUER}/protocol/openid-connect/logout`
			});
		}
	});

	it('fills only the missing entries from the fallback', async () => {
		const fetchImpl = vi
			.fn()
			.mockResolvedValue(jsonResponse({ token_endpoint: 'https://example.test/token' }));
		const result = await discoverEndpoints(ISSUER, fetchImpl);
		expect(result.token).toBe('https://example.test/token');
		expect(result.authorization).toBe(`${ISSUER}/protocol/openid-connect/auth`);
	});

	it('tolerates a trailing slash on the issuer', async () => {
		const fetchImpl = vi.fn().mockRejectedValue(new Error('offline'));
		const result = await discoverEndpoints(`${ISSUER}/`, fetchImpl);
		expect(result.token).toBe(`${ISSUER}/protocol/openid-connect/token`);
	});
});

describe('exchangeCode', () => {
	it('sends the PKCE verifier and no client secret', async () => {
		const fetchImpl = vi
			.fn()
			.mockResolvedValue(jsonResponse({ access_token: 'at', token_type: 'Bearer' }));
		await exchangeCode(config, endpoints, { code: 'c-1', verifier: 'v-1' }, fetchImpl);

		const [url, init] = fetchImpl.mock.calls[0];
		expect(url).toBe(endpoints.token);
		const body = new URLSearchParams(init.body as string);
		expect(body.get('grant_type')).toBe('authorization_code');
		expect(body.get('code_verifier')).toBe('v-1');
		expect(body.get('client_id')).toBe('lagerkuechen-planer');
		expect(body.get('redirect_uri')).toBe(config.redirectUri);
		expect(body.has('client_secret')).toBe(false);
	});

	it('maps the response onto a TokenSet', async () => {
		const fetchImpl = vi.fn().mockResolvedValue(
			jsonResponse({
				access_token: 'at',
				refresh_token: 'rt',
				expires_in: 300,
				token_type: 'Bearer',
				scope: 'openid ecamp-api'
			})
		);
		await expect(
			exchangeCode(config, endpoints, { code: 'c', verifier: 'v' }, fetchImpl)
		).resolves.toEqual({
			accessToken: 'at',
			refreshToken: 'rt',
			expiresIn: 300,
			tokenType: 'Bearer',
			scope: 'openid ecamp-api'
		});
	});

	it('reports a rejected grant as oauth_failed', async () => {
		const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ error: 'invalid_grant' }, 400));
		await expect(
			exchangeCode(config, endpoints, { code: 'c', verifier: 'v' }, fetchImpl)
		).rejects.toMatchObject({ code: 'oauth_failed' });
	});

	it('reports a provider outage as server_error', async () => {
		const fetchImpl = vi.fn().mockResolvedValue(new Response('boom', { status: 503 }));
		await expect(
			exchangeCode(config, endpoints, { code: 'c', verifier: 'v' }, fetchImpl)
		).rejects.toMatchObject({ code: 'server_error' });
	});

	it('reports a network failure as unreachable', async () => {
		const fetchImpl = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));
		await expect(
			exchangeCode(config, endpoints, { code: 'c', verifier: 'v' }, fetchImpl)
		).rejects.toMatchObject({ code: 'unreachable' });
	});

	it('rejects a 200 that carries no access token', async () => {
		const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ token_type: 'Bearer' }));
		await expect(
			exchangeCode(config, endpoints, { code: 'c', verifier: 'v' }, fetchImpl)
		).rejects.toMatchObject({ code: 'unexpected_response' });
	});

	it('never puts the token in the error message', async () => {
		const fetchImpl = vi
			.fn()
			.mockResolvedValue(new Response('{"error":"invalid_grant"}', { status: 400 }));
		const error = await exchangeCode(
			config,
			endpoints,
			{ code: 'c', verifier: 'super-secret-verifier' },
			fetchImpl
		).catch((e: EcampError) => e);
		expect((error as EcampError).message).not.toContain('super-secret-verifier');
	});
});

describe('refreshTokens', () => {
	it('uses the refresh grant', async () => {
		const fetchImpl = vi
			.fn()
			.mockResolvedValue(jsonResponse({ access_token: 'new', token_type: 'Bearer' }));
		await refreshTokens(config, endpoints, 'rt-1', fetchImpl);
		const body = new URLSearchParams(fetchImpl.mock.calls[0][1].body as string);
		expect(body.get('grant_type')).toBe('refresh_token');
		expect(body.get('refresh_token')).toBe('rt-1');
	});
});

describe('decodeJwtPayload', () => {
	it('reads the claims', () => {
		expect(decodeJwtPayload(jwt({ sub: 'u-1', exp: 123 }))).toEqual({ sub: 'u-1', exp: 123 });
	});

	it('returns null for anything malformed instead of throwing', () => {
		for (const bad of ['', 'not-a-jwt', 'a.b', 'a.!!!.c']) {
			expect(decodeJwtPayload(bad)).toBeNull();
		}
	});
});

describe('tokenExpiry / needsRefresh', () => {
	const now = 1_700_000_000_000;
	const nowSeconds = Math.floor(now / 1000);

	it('prefers the exp claim over expires_in', () => {
		const tokens = {
			accessToken: jwt({ exp: nowSeconds + 900 }),
			expiresIn: 60,
			tokenType: 'Bearer'
		};
		expect(tokenExpiry(tokens, now)).toBe(nowSeconds + 900);
	});

	it('falls back to expires_in when there is no exp claim', () => {
		const tokens = { accessToken: 'opaque-token', expiresIn: 300, tokenType: 'Bearer' };
		expect(tokenExpiry(tokens, now)).toBe(nowSeconds + 300);
	});

	it('returns null when the lifetime is unknown', () => {
		expect(tokenExpiry({ accessToken: 'opaque', tokenType: 'Bearer' }, now)).toBeNull();
	});

	it('renews shortly before expiry, not after', () => {
		const soon = { accessToken: jwt({ exp: nowSeconds + 10 }), tokenType: 'Bearer' };
		const later = { accessToken: jwt({ exp: nowSeconds + 600 }), tokenType: 'Bearer' };
		expect(needsRefresh(soon, now)).toBe(true);
		expect(needsRefresh(later, now)).toBe(false);
	});

	it('treats an already expired token as needing a refresh', () => {
		const expired = { accessToken: jwt({ exp: nowSeconds - 1 }), tokenType: 'Bearer' };
		expect(needsRefresh(expired, now)).toBe(true);
	});

	it('does not refresh when the lifetime is unknown', () => {
		expect(needsRefresh({ accessToken: 'opaque', tokenType: 'Bearer' }, now)).toBe(false);
	});
});
