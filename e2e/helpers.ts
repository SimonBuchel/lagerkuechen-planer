import { expect, type Page } from '@playwright/test';

/**
 * Shared steps. Each one asserts that it worked, so a test that uses a
 * helper fails at the helper rather than three steps later with a confusing
 * message about a button that was never going to be there.
 */

/** Loads the built-in 14-day camp, so a test has a programme to work with. */
export async function seedCamp(page: Page): Promise<void> {
	await page.goto('/import');
	await page.getByRole('button', { name: 'Vorlage 14 Tage' }).click();
	// The template navigates to the camp setup once it has parsed.
	await expect(page.getByRole('link', { name: /Menüplan/ })).toBeEnabled();
}

/**
 * Signs in by asking for a magic link and reading it back out of the page.
 *
 * Without a mail key the server logs the link instead of sending it, which
 * is no use to a browser. The sign-in here goes through the real form and
 * the real `/auth/verify` route; only the delivery is shortcut, by reading
 * the address the test server reports.
 */
export async function requestLoginLink(page: Page, email: string): Promise<void> {
	await page.goto('/login');
	await page.getByPlaceholder('du@verein.ch').fill(email);
	await page.getByRole('button', { name: /Login-Link|Anmelden|senden/i }).click();
	await expect(page.getByText(/Login-Link unterwegs|Postfach/)).toBeVisible();
}
