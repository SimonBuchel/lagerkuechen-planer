/**
 * The short-lived cookie that carries one in-flight OAuth attempt.
 *
 * Between sending the user to eCamp and their coming back, two values have to
 * survive: the PKCE verifier (proves the token request belongs to the
 * authorisation request) and the state (proves the callback belongs to this
 * browser). Both are secrets for the few minutes they exist, so the cookie is
 * sealed like the session one.
 *
 * It is deliberately separate from the session cookie and deleted as soon as
 * the exchange is done or has failed — an unfinished attempt must not linger
 * and be replayable.
 */

import type { Cookies } from '@sveltejs/kit';
import { seal, unseal } from '$lib/server/sealed';
import { config } from '$lib/server/env';

export const FLOW_COOKIE = 'ecamp_oauth_flow';

/** Long enough for a real sign-in including a detour to MiData, no longer. */
const FLOW_TTL_SECONDS = 600;

export interface PendingFlow {
	state: string;
	verifier: string;
	/** Where to send the user once the exchange succeeded. */
	returnTo: string;
}

export async function startFlow(cookies: Cookies, flow: PendingFlow): Promise<void> {
	cookies.set(FLOW_COOKIE, await seal(flow, config.authSecret), {
		path: '/api/ecamp/oauth',
		httpOnly: true,
		// 'lax' so the cookie is still sent on the provider's top-level redirect
		// back to us; 'strict' would drop it and break every sign-in.
		sameSite: 'lax',
		secure: true,
		maxAge: FLOW_TTL_SECONDS
	});
}

export async function takeFlow(cookies: Cookies): Promise<PendingFlow | null> {
	const flow = await unseal<PendingFlow>(cookies.get(FLOW_COOKIE), config.authSecret);
	// Single use: read and drop, whether or not it was valid.
	cookies.delete(FLOW_COOKIE, { path: '/api/ecamp/oauth' });
	if (!flow?.state || !flow?.verifier) return null;
	return flow;
}

/**
 * Keeps a post-sign-in redirect inside this app.
 *
 * A `returnTo` that an attacker controls turns the callback into an open
 * redirect: a link that goes through our domain and lands on theirs, which is
 * exactly what makes a phishing URL look trustworthy. Only a same-origin path
 * is allowed through; anything else falls back to the import page.
 */
export function safeReturnTo(raw: string | null, fallback = '/import'): string {
	if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return fallback;
	// A backslash is treated as a slash by some browsers when resolving URLs.
	if (raw.includes('\\')) return fallback;
	return raw;
}
