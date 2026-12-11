/**
 * GET /api/ecamp/oauth/start — begins the sign-in with eCamp.
 *
 * Creates a PKCE pair and a state, stores both in a sealed, single-use cookie
 * and redirects to eCamp's Keycloak. Nothing secret travels in the URL: only
 * the challenge, which is a hash of the verifier.
 *
 * Query parameters (all optional):
 *   returnTo  - where to land afterwards; same-origin paths only
 *   idp       - identity-provider hint, e.g. `pbsmidata`
 *   lang      - preferred language for the eCamp login page (de/fr/it)
 */

import { redirect, type RequestHandler } from '@sveltejs/kit';
import { authorizationUrl, createPkcePair, discoverEndpoints, randomToken } from '$lib/ecamp/oauth';
import { oauthConfig } from '$lib/server/env';
import { clientKey, RateLimiter } from '$lib/server/ratelimit';
import { ecampDisabled, errorResponse, oauthDisabled } from '../../_session';
import { safeReturnTo, startFlow } from '../_flow';

/** Starting a flow is cheap for us but costs eCamp a page render. */
const limiter = new RateLimiter({ limit: 20, windowMs: 60_000 });

const UI_LOCALES = new Set(['de', 'fr', 'it']);

/**
 * Prepares the flow and returns where to send the user.
 *
 * Kept separate from the handler so the redirect — which SvelteKit performs by
 * throwing — happens outside the try block and cannot be mistaken for a
 * failure.
 */
async function beginSignIn(
	url: URL,
	cookies: Parameters<RequestHandler>[0]['cookies'],
	fetchImpl: typeof fetch
): Promise<string> {
	const oauth = oauthConfig();
	const [{ verifier, challenge }, endpoints] = await Promise.all([
		createPkcePair(),
		discoverEndpoints(oauth.issuer, fetchImpl)
	]);
	const state = randomToken();

	await startFlow(cookies, {
		state,
		verifier,
		returnTo: safeReturnTo(url.searchParams.get('returnTo'))
	});

	const lang = url.searchParams.get('lang');
	return authorizationUrl(oauth, endpoints, {
		state,
		challenge,
		idpHint: url.searchParams.get('idp') ?? undefined,
		uiLocales: lang && UI_LOCALES.has(lang) ? lang : undefined
	});
}

export const GET: RequestHandler = async ({ url, cookies, request, getClientAddress, fetch }) => {
	const disabled = ecampDisabled() ?? oauthDisabled();
	if (disabled) return disabled;

	const quota = limiter.check(clientKey(request, getClientAddress));
	if (!quota.allowed) {
		return new Response(null, {
			status: 429,
			headers: { 'retry-after': String(quota.retryAfterSeconds) }
		});
	}

	let target: string;
	try {
		target = await beginSignIn(url, cookies, fetch);
	} catch (err) {
		return errorResponse(err, cookies);
	}
	redirect(302, target);
};
