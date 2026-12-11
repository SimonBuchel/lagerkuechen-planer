/**
 * Server hooks: language negotiation and security headers on every response.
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

/** The languages the app is translated into; the first is the fallback. */
const LOCALES = ['de', 'fr', 'it'] as const;

/**
 * Picks the response language from `Accept-Language`.
 *
 * The in-app switcher keeps its choice in localStorage, which the server
 * cannot see. For the few strings the server produces on its own — the eCamp
 * error messages — the browser's own preference is the best signal available,
 * and it is what the header is for.
 */
export function negotiateLocale(header: string | null): string {
	if (!header) return LOCALES[0];
	const accepted = header
		.split(',')
		.map((part) => {
			const [tag, ...params] = part.trim().split(';');
			const quality = params
				.map((p) => /^q=([\d.]+)$/.exec(p.trim())?.[1])
				.find((q) => q !== undefined);
			return { tag: tag.toLowerCase(), quality: quality ? Number(quality) : 1 };
		})
		.filter((entry) => Number.isFinite(entry.quality) && entry.quality > 0)
		.sort((a, b) => b.quality - a.quality);

	for (const { tag } of accepted) {
		const base = tag.split('-')[0];
		const match = LOCALES.find((locale) => locale === base);
		if (match) return match;
	}
	return LOCALES[0];
}

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.locale = negotiateLocale(event.request.headers.get('accept-language'));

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
