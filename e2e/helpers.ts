import { expect, type BrowserContext, type Page } from '@playwright/test';
import { signMagicToken } from '../src/lib/auth/token';

/**
 * The secret the test server runs with, from playwright.config.ts.
 *
 * Knowing it is what lets a test mint a session rather than ask the app for
 * one: signing in needs a database, and the suite has none. The cookie is
 * still verified by the real gate with the real HMAC, so what is shortcut is
 * the sign-in form, not the check.
 */
const E2E_SECRET = 'e2e-secret-value-not-used-anywhere-else';

/**
 * Shared steps. Each one asserts that it worked, so a test that uses a
 * helper fails at the helper rather than three steps later with a confusing
 * message about a button that was never going to be there.
 */

/**
 * Puts a valid session cookie in the browser.
 *
 * Must run before the first navigation: every app page is behind the gate in
 * hooks.server.ts and would otherwise redirect to /login.
 */
export async function signIn(context: BrowserContext, email = 'test@beispiel.ch'): Promise<void> {
	await context.addCookies([
		{
			name: 'lk_session',
			value: signMagicToken(email, E2E_SECRET, 30 * 24 * 60 * 60),
			url: 'http://localhost:4173'
		}
	]);
}

/** Loads the built-in 14-day camp, so a test has a programme to work with. */
export async function seedCamp(page: Page): Promise<void> {
	await page.goto('/import');
	await page.getByRole('button', { name: 'Vorlage 14 Tage' }).click();
	// The template navigates to the camp setup once it has parsed.
	await expect(page.getByRole('link', { name: /Menüplan/ })).toBeEnabled();
}

/**
 * Asks for a password-reset link.
 *
 * Without a mail key the server logs the link instead of sending it, so the
 * test can only check what the page says, not follow the link. That is the
 * part that matters here: the wording must not reveal whether the address
 * has an account.
 */
export async function requestPasswordReset(page: Page, email: string): Promise<void> {
	await page.goto('/passwort-vergessen');
	await page.getByLabel('E-Mail *', { exact: true }).fill(email);
	await page.getByRole('button', { name: /Link schicken/i }).click();
}
