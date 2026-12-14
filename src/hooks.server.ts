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

import { redirect, type Handle } from '@sveltejs/kit';
import { isConfigured } from '$lib/server/env';
import { sessionEmail } from '$lib/server/session';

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

/**
 * The paths reachable without signing in.
 *
 * An allowlist rather than a list of protected routes: a new page is private
 * by default, and forgetting to guard one is no longer a way to leak it. The
 * legal pages have to stay open because the law requires them to be reachable
 * without an account, and /login would otherwise link to pages it bounces
 * people away from.
 */
const PUBLIC_PATHS = new Set([
	'/login',
	'/registrieren',
	'/passwort-vergessen',
	'/passwort-neu',
	'/agb',
	'/datenschutz',
	'/impressum',
	'/api/health'
]);

/** Prefixes that are public: the sign-in callbacks and webhooks. */
const PUBLIC_PREFIXES = ['/auth/', '/api/webhooks/', '/api/cron/'];

/**
 * Whether a path may be seen without an account.
 *
 * "/" is not public, but it is not protected here either -- its own load
 * function decides between the camp list and the sign-in page, and it needs
 * to keep doing that so a deployment without AUTH_SECRET still shows
 * something rather than bouncing in a loop.
 */
export function isPublicPath(pathname: string): boolean {
	if (pathname === '/') return true;
	if (PUBLIC_PATHS.has(pathname)) return true;
	return PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.locale = negotiateLocale(event.request.headers.get('accept-language'));

	// The gate. Only closed once sign-in actually works: without AUTH_SECRET
	// nobody can authenticate, and redirecting would lock out every visitor,
	// the operator trying to fix it included.
	if (isConfigured.auth && !isPublicPath(event.url.pathname) && !sessionEmail(event.cookies)) {
		if (event.url.pathname.startsWith('/api/')) {
			return new Response(JSON.stringify({ error: 'nicht angemeldet' }), {
				status: 401,
				headers: { 'content-type': 'application/json' }
			});
		}
		redirect(303, '/login');
	}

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
