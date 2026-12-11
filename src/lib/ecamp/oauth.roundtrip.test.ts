/**
 * End-to-end test of the authorization-code flow against a stand-in provider
 * that actually enforces PKCE.
 *
 * The unit tests check each step on its own; this one checks that the steps
 * fit together — that the challenge we send really is verifiable by the
 * verifier we kept, and that an attacker holding only the intercepted code
 * cannot complete the exchange. That is the whole point of PKCE, and it is
 * exactly the property that a mocked token endpoint returning 200 would hide.
 */

import { describe, expect, it } from 'vitest';
import {
	authorizationUrl,
	base64url,
	createPkcePair,
	exchangeCode,
	randomToken,
	readCallback,
	type OAuthConfig,
	type OAuthEndpoints
} from './oauth';

const config: OAuthConfig = {
	issuer: 'https://ecamp.test/keycloak/realms/ecamp',
	clientId: 'lagerkuechen-planer',
	redirectUri: 'https://app.test/api/ecamp/oauth/callback'
};

const endpoints: OAuthEndpoints = {
	authorization: `${config.issuer}/protocol/openid-connect/auth`,
	token: `${config.issuer}/protocol/openid-connect/token`
};

/**
 * A minimal Keycloak stand-in: it records the challenge from the
 * authorization request and, at the token endpoint, recomputes S256 over the
 * submitted verifier and compares — exactly what a real provider does.
 */
function fakeProvider() {
	const issued = new Map<string, { challenge: string; redirectUri: string }>();

	return {
		/** Handles the browser landing on the authorization endpoint. */
		authorize(url: string): URL {
			const params = new URL(url).searchParams;
			expect(params.get('code_challenge_method')).toBe('S256');
			const code = randomToken(16);
			issued.set(code, {
				challenge: params.get('code_challenge') ?? '',
				redirectUri: params.get('redirect_uri') ?? ''
			});
			const back = new URL(config.redirectUri);
			back.searchParams.set('code', code);
			back.searchParams.set('state', params.get('state') ?? '');
			return back;
		},

		/** The token endpoint, as an injectable `fetch`. */
		fetch: (async (_url: string, init?: RequestInit) => {
			const body = new URLSearchParams(String(init?.body ?? ''));
			const record = issued.get(body.get('code') ?? '');
			if (!record) {
				return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
			}
			// Single use: a code cannot be redeemed twice.
			issued.delete(body.get('code') ?? '');

			const verifier = body.get('code_verifier') ?? '';
			const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
			if (base64url(new Uint8Array(digest)) !== record.challenge) {
				return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
			}
			if (body.get('redirect_uri') !== record.redirectUri) {
				return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
			}
			return new Response(
				JSON.stringify({ access_token: 'real-token', token_type: 'Bearer', expires_in: 300 }),
				{ status: 200, headers: { 'content-type': 'application/json' } }
			);
		}) as unknown as typeof fetch
	};
}

describe('authorization code flow, end to end', () => {
	it('completes when the verifier matches the challenge', async () => {
		const provider = fakeProvider();
		const { verifier, challenge } = await createPkcePair();
		const state = randomToken();

		const callbackUrl = provider.authorize(
			authorizationUrl(config, endpoints, { state, challenge })
		);
		const { code } = readCallback(callbackUrl, state);
		const tokens = await exchangeCode(config, endpoints, { code, verifier }, provider.fetch);

		expect(tokens.accessToken).toBe('real-token');
	});

	it('an intercepted code is useless without the verifier', async () => {
		const provider = fakeProvider();
		const { challenge } = await createPkcePair();
		const state = randomToken();

		const callbackUrl = provider.authorize(
			authorizationUrl(config, endpoints, { state, challenge })
		);
		const { code } = readCallback(callbackUrl, state);

		// The attacker has the code (it travelled in a URL) but not the verifier,
		// which never left the server. Their own fresh verifier must not work.
		const attacker = await createPkcePair();
		await expect(
			exchangeCode(config, endpoints, { code, verifier: attacker.verifier }, provider.fetch)
		).rejects.toMatchObject({ code: 'oauth_failed' });
	});

	it('a code cannot be redeemed twice', async () => {
		const provider = fakeProvider();
		const { verifier, challenge } = await createPkcePair();
		const state = randomToken();

		const callbackUrl = provider.authorize(
			authorizationUrl(config, endpoints, { state, challenge })
		);
		const { code } = readCallback(callbackUrl, state);

		await exchangeCode(config, endpoints, { code, verifier }, provider.fetch);
		await expect(
			exchangeCode(config, endpoints, { code, verifier }, provider.fetch)
		).rejects.toMatchObject({ code: 'oauth_failed' });
	});

	it('a callback replayed into a different flow is rejected', async () => {
		const provider = fakeProvider();
		const first = await createPkcePair();
		const second = await createPkcePair();
		const firstState = randomToken();
		const secondState = randomToken();

		const callbackUrl = provider.authorize(
			authorizationUrl(config, endpoints, { state: firstState, challenge: first.challenge })
		);

		// The second flow is the one this browser is waiting on, so the first
		// flow's callback must not be accepted for it.
		expect(() => readCallback(callbackUrl, secondState)).toThrowError();
		expect(second.verifier).not.toBe(first.verifier);
	});

	it('the verifier never appears in anything the browser sees', async () => {
		const provider = fakeProvider();
		const { verifier, challenge } = await createPkcePair();
		const state = randomToken();

		const authUrl = authorizationUrl(config, endpoints, { state, challenge });
		const callbackUrl = provider.authorize(authUrl);

		expect(authUrl).not.toContain(verifier);
		expect(callbackUrl.toString()).not.toContain(verifier);
	});
});
