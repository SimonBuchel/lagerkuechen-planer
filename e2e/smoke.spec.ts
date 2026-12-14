import { expect, test } from '@playwright/test';
import { signIn } from './helpers';

/**
 * Every page renders, and renders readably.
 *
 * The readability check is here because of a real regression: when the app
 * took on eCamp's blue-grey background, several pages kept their dark text
 * and became unreadable. Nothing failed — the tests were all green and the
 * build was clean. Only looking at the page showed it.
 */

// "/" is deliberately absent: signed out it redirects to /login, so there is
// no page of its own left to render. The redirect has its own test below.
const PAGES = [
	// `account: false` are the pages reachable without signing in. "/" is not
	// among them: signed out it redirects to /login, which has its own test.
	{ path: '/import', heading: /Programm importieren/, account: true },
	{ path: '/rezepte', heading: /Rezept-Bibliothek/, account: true },
	{ path: '/login', heading: /Anmelden/, account: false },
	{ path: '/registrieren', heading: /Konto erstellen/, account: false },
	{ path: '/passwort-vergessen', heading: /Passwort vergessen/, account: false },
	{ path: '/agb', heading: /Nutzungsbedingungen/, account: false },
	{ path: '/datenschutz', heading: /Datenschutz/, account: false },
	{ path: '/impressum', heading: /Impressum/, account: false }
];

for (const { path, heading, account } of PAGES) {
	test(`${path} rendert`, async ({ page, context }) => {
		if (account) await signIn(context);
		const problems: string[] = [];
		page.on('pageerror', (error) => problems.push(String(error)));

		const response = await page.goto(path);
		expect(response?.status(), `${path} sollte 200 liefern`).toBe(200);
		await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
		expect(problems, `${path} warf einen Fehler`).toEqual([]);
	});
}

test('kein dunkler Text auf dunklem Grund', async ({ page, context }) => {
	// Signed in, so the camp pages render instead of redirecting. /login and
	// the legal pages render either way.
	await signIn(context);
	// The page background is painted on <html>, not on a wrapper. An earlier
	// version of this check walked up only to <body> and so never found the
	// painted background at all -- it reported zero problems on a page that
	// visibly had them. A check that cannot fail is worse than none.
	for (const { path } of [...PAGES, { path: '/menu' }, { path: '/admin' }, { path: '/einkauf' }]) {
		await page.goto(path);
		const unreadable = await page.evaluate(() => {
			const PAGE_BG = 'rgb(84, 110, 122)';
			const bad: string[] = [];
			const canvas = document.createElement('canvas');
			canvas.width = 1;
			canvas.height = 1;

			for (const element of document.querySelectorAll('p,span,h1,h2,h3,h4,a,li,label,button')) {
				if (element.children.length > 0) continue;
				const content = element.textContent?.trim();
				if (!content) continue;

				// The nearest ancestor that actually paints a background,
				// <html> included.
				let node: Element | null = element;
				let background = '';
				while (node) {
					const painted = getComputedStyle(node).backgroundColor;
					if (painted && painted !== 'rgba(0, 0, 0, 0)') {
						background = painted;
						break;
					}
					node = node.parentElement;
				}
				if (background !== PAGE_BG) continue;

				// Modern CSS gives colours as oklch() or oklab(), which cannot be
				// read as three 0-255 numbers: parsing them as such made white
				// text at 70% opacity look almost black. The canvas converts to
				// sRGB bytes, whatever colour space the stylesheet used.
				const colour = getComputedStyle(element).color;
				const context = canvas.getContext('2d');
				if (!context) continue;
				context.clearRect(0, 0, 1, 1);
				context.fillStyle = colour;
				context.fillRect(0, 0, 1, 1);
				const [red, green, blue, opacity] = context.getImageData(0, 0, 1, 1).data;

				const luminance = 0.299 * red + 0.587 * green + 0.114 * blue;
				const alpha = opacity / 255;
				if (luminance < 140 || alpha < 0.5) bad.push(`${content.slice(0, 40)} [${colour}]`);
			}
			return bad;
		});
		expect(unreadable, `${path} hat unlesbaren Text`).toEqual([]);
	}
});

test('Die Startseite ist ohne Anmeldung zu', async ({ page }) => {
	// The planner organises somebody's camp. A stranger has nothing to read
	// here, and a landing page would be one more surface making the same
	// claims; the sign-in page is the whole front door.
	await page.goto('/');
	await expect(page).toHaveURL(/\/login$/);
	await expect(page.getByRole('heading', { name: 'Anmelden', level: 1 })).toBeVisible();
});

test('Auch das Dashboard ist ohne Anmeldung zu', async ({ page }) => {
	await page.goto('/meine-lager');
	await expect(page).toHaveURL(/\/login/);
});

test('Sicherheits-Header sind gesetzt', async ({ page }) => {
	const response = await page.goto('/login');
	const headers = response?.headers() ?? {};
	expect(headers['x-content-type-options']).toBe('nosniff');
	expect(headers['referrer-policy']).toBeTruthy();
	expect(headers['content-security-policy']).toContain("default-src 'self'");
	// No webfont CDN: the font is self-hosted, and the policy has to say so.
	expect(headers['content-security-policy']).toContain("font-src 'self'");
});
