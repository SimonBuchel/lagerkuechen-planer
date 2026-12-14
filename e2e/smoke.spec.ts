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
	// The page background is painted on <html>, not on a wrapper. An earlier
	// version of this check walked up only to <body> and so never found the
	// painted background at all -- it reported zero problems on a page that
	// visibly had them. A check that cannot fail is worse than none.
	for (const { path } of [...PAGES, { path: '/menu' }, { path: '/lager' }, { path: '/einkauf' }]) {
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

test('Sicherheits-Header sind gesetzt', async ({ page }) => {
	const response = await page.goto('/');
	const headers = response?.headers() ?? {};
	expect(headers['x-content-type-options']).toBe('nosniff');
	expect(headers['referrer-policy']).toBeTruthy();
	expect(headers['content-security-policy']).toContain("default-src 'self'");
	// No webfont CDN: the font is self-hosted, and the policy has to say so.
	expect(headers['content-security-policy']).toContain("font-src 'self'");
});
