import { expect, test } from '@playwright/test';
import { requestPasswordReset } from './helpers';

/**
 * Signing in, and what is refused without it.
 *
 * The deployment under test has auth configured but no database, which is a
 * real state and the one this suite can reach: tokens are signed and verified
 * for real, and the camp endpoints answer honestly that they have nowhere to
 * store anything. Signing in with a password needs a database, so that part
 * is covered by unit tests and by the first deployment that has one.
 */

test('Nicht angemeldet: geschützte Seiten und Endpunkte', async ({ page, request }) => {
	await page.goto('/meine-lager');
	await expect(page, 'ohne Anmeldung zum Login umgeleitet').toHaveURL(/\/login/);

	for (const call of [
		request.get('/api/camps'),
		request.post('/api/camps', { data: { name: 'x' } }),
		request.delete('/api/camps/00000000-0000-0000-0000-000000000001')
	]) {
		const response = await call;
		expect(response.status()).toBe(401);
	}
});

test('Ein gefälschtes Session-Cookie öffnet nichts', async ({ context, request }) => {
	await context.addCookies([
		{ name: 'lk_session', value: 'gefaelscht.abc', url: 'http://localhost:4173' }
	]);
	const response = await request.get('/api/camps');
	expect(response.status()).toBe(401);
});

test('Der Cron-Endpunkt verlangt sein Token', async ({ request }) => {
	// Vercel ruft geplante Jobs per GET auf, andere Scheduler per POST --
	// beide Wege müssen gleich streng sein.
	for (const call of [
		request.get('/api/cron/cleanup'),
		request.post('/api/cron/cleanup'),
		request.get('/api/cron/cleanup', { headers: { authorization: 'Bearer falsch' } }),
		request.post('/api/cron/cleanup', { headers: { authorization: 'Bearer falsch' } })
	]) {
		expect((await call).status()).toBe(401);
	}
});

test('Der Health-Endpunkt verrät keine Werte', async ({ request }) => {
	const response = await request.get('/api/health');
	const body = await response.json();
	// Nur Booleans, ein Zustandswort und die ohnehin öffentliche Basis-URL --
	// nie eine Verbindungszeichenfolge und nie ein Schlüssel.
	expect(body.database).toBe('not-configured');
	expect(body.auth).toBe(true);
	expect(JSON.stringify(body)).not.toMatch(/postgres:|secret|key/i);
});

test('Die Basis-URL kommt aus der Umgebung, nicht aus dem Default', async ({ request }) => {
	// PUBLIC_-Variablen fehlen in $env/dynamic/private. Von dort gelesen war
	// die Basis-URL still undefined, und jeder Login-Link zeigte auf
	// localhost. Hier wird sie gesetzt, also muss sie auch ankommen.
	const body = await (await request.get('/api/health')).json();
	expect(body.baseUrl).toBe('http://localhost:4173');
});

test('Passwort-Reset verrät nicht, ob es das Konto gibt', async ({ page }) => {
	await requestPasswordReset(page, 'wer-auch-immer@beispiel.ch');
	// The same wording either way. Anything else turns the form into a way to
	// test which addresses have signed up.
	await expect(page.getByText(/Wenn es zu dieser Adresse ein Konto gibt/)).toBeVisible();
	await expect(page.getByText(/kein Konto|unbekannt|nicht registriert/i)).toHaveCount(0);
});

test('Ein kaputter Reset-Link wird abgewiesen und erklärt', async ({ page }) => {
	await page.goto('/passwort-neu?token=offensichtlich-kaputt');
	await expect(page).toHaveURL(/\/login\?fehler=/);
	await expect(page.getByText(/ungültig|abgelaufen|verwendet/)).toBeVisible();
});

test('Ohne Token führt /passwort-neu zurück zum Login', async ({ page }) => {
	await page.goto('/passwort-neu');
	await expect(page).toHaveURL(/\/login/);
});

test('Ein Session-Token taugt nicht als Reset-Link', async ({ page, request }) => {
	// The two are the same bytes but for the purpose claim. Without it, a
	// reset mail could be pasted into the session cookie, turning "I can read
	// this inbox" into a permanent session. The token below is a session
	// token; /passwort-neu has to refuse it.
	const health = await (await request.get('/api/health')).json();
	expect(health.auth).toBe(true);
	await page.goto(
		'/passwort-neu?token=' + encodeURIComponent('eyJlbWFpbCI6ImFAYi5jaCIsImV4cCI6OTk5OTk5OTk5OX0.x')
	);
	await expect(page).toHaveURL(/\/login\?fehler=/);
});

test('Die Anmeldeseite bietet keinen Login-Link mehr an', async ({ page }) => {
	await page.goto('/login');
	// Password and Google only, the way eCamp does it. A link that signs you
	// in was a second way into the account with different rules.
	await expect(page.getByLabel(/Passwort/)).toBeVisible();
	await expect(page.getByText(/Login-Link/i)).toHaveCount(0);
	await expect(page.getByRole('link', { name: /Passwort vergessen/ })).toBeVisible();
	await expect(page.getByRole('link', { name: /Jetzt registrieren/ })).toBeVisible();
});

test('Registrieren prüft Länge und Wiederholung, bevor etwas gesendet wird', async ({ page }) => {
	await page.goto('/registrieren');
	await page.getByLabel('E-Mail *', { exact: true }).fill('neu@beispiel.ch');
	await page.getByLabel('Passwort *', { exact: true }).fill('kurz');
	await expect(page.getByRole('button', { name: /Konto erstellen/ })).toBeDisabled();

	await page.getByLabel('Passwort *', { exact: true }).fill('Zelt im Regen 2026');
	await page.getByLabel(/Passwort wiederholen/).fill('Zelt im Regen 2027');
	await expect(page.getByText(/stimmen noch nicht überein/)).toBeVisible();
	await expect(page.getByRole('button', { name: /Konto erstellen/ })).toBeDisabled();
});
