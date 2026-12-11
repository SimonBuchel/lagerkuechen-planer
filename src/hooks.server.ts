/**
 * Server hooks: security headers on every response.
 *
 * The Content-Security-Policy itself is configured in `vite.config.ts` under
 * the SvelteKit `csp` option, because SvelteKit has to add a nonce to its own
 * hydration script — a hand-written CSP header here would either break
 * hydration or have to allow `unsafe-inline`, which defeats the purpose.
 *
 * Everything below is what CSP does not cover.
 */

import type { Handle } from '@sveltejs/kit';

/** One year, the minimum for HSTS preload eligibility. */
const HSTS_MAX_AGE = 31_536_000;

/**
 * Headers applied to every response.
 *
 * - `nosniff` stops the browser from treating an upload as script.
 * - `strict-origin-when-cross-origin` keeps paths (which can contain camp
 *   identifiers) out of the Referer header sent to other sites.
 * - The permissions policy switches off device APIs the app never uses, so a
 *   future injected script cannot reach for them either.
 * - `DENY` plus `frame-ancestors 'none'` in the CSP blocks clickjacking in both
 *   modern and legacy browsers.
 */
const SECURITY_HEADERS: Record<string, string> = {
	'X-Content-Type-Options': 'nosniff',
	'Referrer-Policy': 'strict-origin-when-cross-origin',
	'X-Frame-Options': 'DENY',
	'Permissions-Policy':
		'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()',
	'Cross-Origin-Opener-Policy': 'same-origin',
	'Cross-Origin-Resource-Policy': 'same-origin',
	'Origin-Agent-Cluster': '?1'
};

export const handle: Handle = async ({ event, resolve }) => {
	const response = await resolve(event);

	for (const [header, value] of Object.entries(SECURITY_HEADERS)) {
		response.headers.set(header, value);
	}

	// Only meaningful over TLS, and setting it on a plain-HTTP dev server would
	// pin localhost to https in the browser for a year.
	if (event.url.protocol === 'https:') {
		response.headers.set(
			'Strict-Transport-Security',
			`max-age=${HSTS_MAX_AGE}; includeSubDomains; preload`
		);
	}

	return response;
};
