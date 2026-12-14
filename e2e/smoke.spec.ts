import { expect, test } from '@playwright/test';

/**
 * Every page renders, and renders readably.
 *
 * The readability check is here because of a real regression: when the app
 * took on eCamp's blue-grey background, several pages kept their dark text
 * and became unreadable. Nothing failed — the tests were all green and the
 * build was clean. Only looking at the page showed it.
 */

const PAGES = [
	{ path: '/', heading: 'Lagerküchen-Planer' },
	{ path: '/import', heading: /Programm importieren/ },
	{ path: '/rezepte', heading: /Rezept-Bibliothek/ },
	{ path: '/login', heading: /Anmelden/ },
	{ path: '/agb', heading: /Nutzungsbedingungen/ },
	{ path: '/datenschutz', heading: /Datenschutz/ },
	{ path: '/impressum', heading: /Impressum/ }
];

for (const { path, heading } of PAGES) {
	test(`${path} rendert`, async ({ page }) => {
		const problems: string[] = [];
		page.on('pageerror', (error) => problems.push(String(error)));

		const response = await page.goto(path);
		expect(response?.status(), `${path} sollte 200 liefern`).toBe(200);
		await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
		expect(problems, `${path} warf einen Fehler`).toEqual([]);
	});
}

test('kein dunkler Text auf dunklem Grund', async ({ page }) => {
	for (const { path } of PAGES) {
		await page.goto(path);
		const unreadable = await page.evaluate(() => {
			const bad: string[] = [];
			for (const element of document.querySelectorAll('p,span,h1,h2,h3,a,li,label,button')) {
				if (element.children.length > 0) continue;
				const content = element.textContent?.trim();
				if (!content) continue;

				// The nearest ancestor that actually paints a background.
				let node: Element | null = element;
				let onPageBackground = false;
				while (node && node !== document.documentElement) {
					const background = getComputedStyle(node).backgroundColor;
					if (background && background !== 'rgba(0, 0, 0, 0)') {
						onPageBackground = background.includes('84, 110, 122');
						break;
					}
					node = node.parentElement;
				}
				if (!onPageBackground) continue;

				const parts = getComputedStyle(element).color.match(/[\d.]+/g);
				if (!parts) continue;
				const luminance = 0.299 * +parts[0] + 0.587 * +parts[1] + 0.114 * +parts[2];
				const alpha = parts[3] === undefined ? 1 : +parts[3];
				if (luminance < 140 || alpha < 0.5) bad.push(content.slice(0, 40));
			}
			return bad;
		});
		expect(unreadable, `${path} hat unlesbaren Text`).toEqual([]);
	}
});

test('Sicherheits-Header sind gesetzt', async ({ page }) => {
	const response = await page.goto('/');
	const headers = response?.headers() ?? {};
	expect(headers['x-content-type-options']).toBe('nosniff');
	expect(headers['referrer-policy']).toBeTruthy();
	expect(headers['content-security-policy']).toContain("default-src 'self'");
	// No webfont CDN: the font is self-hosted, and the policy has to say so.
	expect(headers['content-security-policy']).toContain("font-src 'self'");
});
