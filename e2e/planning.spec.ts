import { expect, test } from '@playwright/test';
import { seedCamp } from './helpers';

/**
 * The path a leader actually walks: a programme comes in, a menu comes out,
 * and the shopping list and dossier follow from it.
 *
 * Each step asserts something the planner computed, not just that a page
 * appeared. A menu page that renders with every slot empty is a broken app
 * that passes a "does it render" test.
 */

test('Programm importieren ergibt einen Menüplan', async ({ page }) => {
	await seedCamp(page);

	await page.getByRole('link', { name: /Menüplan/ }).click();
	await expect(page).toHaveURL(/\/menu/);

	// Fourteen days in, fourteen day cards out.
	await expect(page.getByRole('heading', { name: /^Tag \d+/ })).toHaveCount(14);

	// The meals carry the serving time taken from the programme's ES blocks,
	// in the shape eCamp uses.
	await expect(page.getByText('07:30 – 08:15').first()).toBeVisible();

	// Every core slot of the first day has a dish, not a placeholder.
	const firstDay = page.locator('section').filter({ hasText: 'Tag 1' }).first();
	const chosen = firstDay.locator('select');
	expect(await chosen.count()).toBeGreaterThan(0);
	for (const select of await chosen.all()) {
		expect(await select.inputValue()).not.toBe('');
	}
});

test('Der Einkauf folgt aus dem Menüplan', async ({ page }) => {
	await seedCamp(page);
	await page.getByRole('link', { name: /Einkauf/ }).click();
	await expect(page).toHaveURL(/\/einkauf/);

	// A fortnight for 31 people is not a short list. The list items are the
	// checkboxes inside it -- the page also has a Grossverbraucher toggle,
	// which is a setting and not a line to tick off.
	const lines = page.locator('li').getByRole('checkbox');
	expect(await lines.count()).toBeGreaterThan(20);

	// Ticking one survives a reload: the list is used in a shop, on a phone,
	// and a reload there must not undo an hour of ticking.
	await lines.first().check();
	await page.reload();
	await expect(page.locator('li').getByRole('checkbox').first()).toBeChecked();
});

test('Das Dossier ist druckbar und nennt die Notfallnummern', async ({ page }) => {
	await seedCamp(page);
	await page.goto('/dossier');

	await expect(page.getByRole('heading', { name: 'Küchendossier' })).toBeVisible();
	// Kapitel 7: the emergency numbers belong on the sheet that hangs in the
	// kitchen, not in a settings page nobody opens during an emergency.
	await expect(page.getByText('144')).toBeVisible();
	await expect(page.getByText('145')).toBeVisible();
	await expect(page.getByText(/Allergie-Blatt/)).toBeVisible();
});

test('Die Personenzahl lässt sich nicht ins Absurde treiben', async ({ page }) => {
	await seedCamp(page);
	await page.goto('/lager');

	// Typing past the cap used to produce a headcount of a billion and a
	// budget to match. HTML's `min`/`max` only block stepping and submitting,
	// never typing, so the clamp has to be in the handler.
	const count = page.locator('input[type="number"]').first();
	await count.fill('999999999');
	await count.blur();

	// The clamped value is what the whole page computes from, so checking the
	// page as a whole is both simpler and stricter than finding one tile.
	await expect(page.locator('body')).not.toContainText('999999999');
	await expect(page.locator('body')).not.toContainText('NaN');
	await expect(page.locator('body')).not.toContainText('Infinity');
	// And it is still a usable number, not zero or blank.
	await expect(page.getByText(/^2007$/)).toBeVisible();
});
