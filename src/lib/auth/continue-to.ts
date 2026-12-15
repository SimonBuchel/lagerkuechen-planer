/**
 * Where to go after signing in or signing up.
 *
 * An invitation link is the reason this exists: somebody who has no account
 * yet has to detour through the registration form, and landing on «Meine
 * Lager» afterwards means digging the mail back out of the inbox.
 *
 * Only a path of this app is ever accepted. A `?weiter=` that somebody else
 * put in a link is an open redirect — the classic shape is a login page that
 * hands the freshly signed-in visitor to a look-alike site — so anything
 * that is not plainly a local path is dropped and the default used instead.
 */

const DEFAULT = '/meine-lager';

export function continueTo(raw: string | null | undefined, fallback = DEFAULT): string {
	if (!raw) return fallback;
	// A link may carry it encoded once; anything stranger is not ours.
	let value: string;
	try {
		value = decodeURIComponent(raw);
	} catch {
		return fallback;
	}
	if (!value.startsWith('/')) return fallback;
	// `//host` and `/\host` are absolute URLs to a browser, not local paths.
	if (value.startsWith('//') || value.startsWith('/\\')) return fallback;
	if (value.includes('\n') || value.includes('\r')) return fallback;
	return value;
}
