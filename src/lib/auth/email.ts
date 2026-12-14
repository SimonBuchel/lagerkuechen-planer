/**
 * What counts as an e-mail address at the sign-in forms.
 *
 * Deliberately loose. The only authority on whether an address exists is
 * whether mail to it arrives; a stricter pattern buys nothing and turns
 * away people with perfectly valid, unusual addresses.
 *
 * It lives here rather than next to a form because a +page.server.ts may
 * only export `load`, `actions` and a handful of options -- SvelteKit
 * rejects the module outright otherwise.
 */
export const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Whether `value` looks like an address worth trying to mail. */
export function looksLikeEmail(value: string): boolean {
	return EMAIL_PATTERN.test(value.trim());
}
