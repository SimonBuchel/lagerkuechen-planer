import { expect, test } from '@playwright/test';
import { requestLoginLink } from './helpers';

/**
 * Signing in, and what is refused without it.
 *
 * The deployment under test has auth configured but no database, which is a
 * real state and the one this suite can reach: the link is signed and
 * verified for real, and the camp endpoints answer honestly that they have
 * nowhere to store anything. The parts that need a database are covered by
 * unit tests and by the first deployment that has one.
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

test('Login-Link anfordern verrät nicht, ob es das Konto gibt', async ({ page }) => {
	await requestLoginLink(page, 'wer-auch-immer@beispiel.ch');
	// The same wording either way: "if an account exists, the link is on its
	// way". Anything else turns the form into a way to test addresses.
	await expect(page.getByText(/Wenn ein Konto existiert/)).toBeVisible();
	await expect(page.getByText(/kein Konto|unbekannt|nicht registriert/i)).toHaveCount(0);
});

test('Ein kaputter Login-Link wird abgewiesen und erklärt', async ({ page }) => {
	await page.goto('/auth/verify?token=offensichtlich-kaputt');
	await expect(page).toHaveURL(/\/login\?fehler=/);
	await expect(page.getByText(/ungültig|abgelaufen|verwendet/)).toBeVisible();
});

test('Ohne Token führt /auth/verify zurück zum Login', async ({ page }) => {
	await page.goto('/auth/verify');
	await expect(page).toHaveURL(/\/login/);
});
