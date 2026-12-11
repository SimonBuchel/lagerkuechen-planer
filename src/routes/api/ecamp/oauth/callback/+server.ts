/**
 * GET /api/ecamp/oauth/callback — eCamp sends the user back here.
 *
 * Validates the state, trades the authorization code for tokens using the
 * PKCE verifier, and stores the result in the sealed session cookie. The
 * access token never reaches the browser.
 *
 * Failures redirect to the import page with a `?ecamp_error=<code>` marker
 * rather than rendering JSON: a person arriving here came from a sign-in
 * button and should land back in the app, not on a raw error document.
 */

import { redirect, type RequestHandler } from '@sveltejs/kit';
import { discoverEndpoints, exchangeCode, readCallback } from '$lib/ecamp/oauth';
import { EcampError, isEcampError } from '$lib/ecamp/errors';
import { oauthConfig } from '$lib/server/env';
import { ecampDisabled, oauthDisabled, writeSession } from '../../_session';
import { safeReturnTo, takeFlow } from '../_flow';

/** Where to send someone whose sign-in did not work out. */
function failureTarget(returnTo: string, code: string): string {
	const separator = returnTo.includes('?') ? '&' : '?';
	return `${returnTo}${separator}ecamp_error=${encodeURIComponent(code)}`;
}

export const GET: RequestHandler = async ({ url, cookies, fetch }) => {
	const disabled = ecampDisabled() ?? oauthDisabled();
	if (disabled) return disabled;

	// Read and drop the pending flow first, so a failed attempt can never be
	// retried with the same verifier.
	const flow = await takeFlow(cookies);
	const returnTo = safeReturnTo(flow?.returnTo ?? null);

	let target: string;
	try {
		if (!flow) {
			throw new EcampError('oauth_state_mismatch', 'Callback without a pending flow cookie.');
		}
		const { code } = readCallback(url, flow.state);
		const oauth = oauthConfig();
		const endpoints = await discoverEndpoints(oauth.issuer, fetch);
		const tokens = await exchangeCode(oauth, endpoints, { code, verifier: flow.verifier }, fetch);
		await writeSession(cookies, { kind: 'oauth', tokens });
		target = returnTo;
	} catch (err) {
		const code = isEcampError(err) ? err.code : 'server_error';
		if (!isEcampError(err) || code === 'server_error') console.error('[ecamp] callback:', err);
		target = failureTarget(returnTo, code);
	}
	redirect(302, target);
};
