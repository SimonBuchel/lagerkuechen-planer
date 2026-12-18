import { expect, test } from '@playwright/test';
import { seedCamp, signIn } from './helpers';

/**
 * The path a leader actually walks: a programme comes in, a menu comes out,
 * and the shopping list and dossier follow from it.
 *
 * Each step asserts something the planner computed, not just that a page
 * appeared. A menu page that renders with every slot empty is a broken app
 * that passes a "does it render" test.
 */

// Every page below is behind the sign-in gate, so each test starts with a
// real, signed session cookie. The gate itself is tested in auth.spec.ts.
test.beforeEach(async ({ context }) => {
	await signIn(context);
});

test('Programm importieren ergibt einen Menüplan', async ({ page }) => {
	await seedCamp(page);

	// The camp's own tab opens the menu plan, the way eCamp's camp tab opens
	// the camp — and it is where opening a camp lands in the first place.
	await page.locator('header a[href="/menu"]').click();
	await expect(page).toHaveURL(/\/menu$/);

	// The list is the overview: one day header per programme day.
	await expect(page.getByRole('heading', { name: /^Tag \d+/ })).toHaveCount(14);

	// Every core meal of the first day has a dish, not a placeholder. The rows
	// are links to the meal, so an empty slot would read 'Noch kein Gericht'.
	const firstDay = page.locator('#tag-0');
	expect(await firstDay.getByRole('link').count()).toBeGreaterThanOrEqual(3);
	await expect(firstDay.getByText('Noch kein Gericht')).toHaveCount(0);

	// The serving time comes from the programme's ES blocks.
	await expect(firstDay.getByText('07:30 – 08:15')).toBeVisible();
});

test('Der Menüplan-Tab zeigt den Kalender', async ({ page }) => {
	await seedCamp(page);

	// «Menüplan» is eCamp's «Programm»: the calendar, on its own page.
	await page.getByRole('link', { name: /Menüplan/ }).click();
	await expect(page).toHaveURL(/\/kalender/);

	// The same fortnight as day columns, headed the way eCamp heads them.
	await expect(page.locator('.ec-grid__dayhead')).toHaveCount(14);

	// And the blocks sit where the meals are served.
	expect(await page.locator('.ec-block').count()).toBeGreaterThan(14);
});

test('Ein Menü öffnet seine Detailseite', async ({ page }) => {
	await seedCamp(page);
	await page.locator('header a[href="/menu"]').click();

	// Clicking a row opens the meal — the one place a meal is edited.
	await page.locator('#tag-0').getByRole('link').first().click();
	await expect(page).toHaveURL(/\/menu\/0\/zmorge/);

	// It carries what a cook needs: the dish, the amounts and the steps.
	await expect(page.getByRole('heading', { name: 'Birchermüesli' })).toBeVisible();
	await expect(page.getByRole('heading', { name: /Zutaten/ })).toBeVisible();
	await expect(page.getByRole('heading', { name: /Zubereitung/ })).toBeVisible();

	// The amounts are a list with units, not prose.
	const amounts = page.locator('table.ec-table tbody tr');
	expect(await amounts.count()).toBeGreaterThan(2);

	// Status and colour are the meal's own, and they stick.
	await page.getByLabel('Status').selectOption('eingekauft');
	await page.getByRole('button', { name: 'Zurück zum Menüplan' }).click();
	await expect(page.locator('#tag-0').getByText('Eingekauft').first()).toBeVisible();
});

test('Ein Block im Kalender öffnet das Menü', async ({ page }) => {
	await seedCamp(page);
	await page.getByRole('link', { name: /Menüplan/ }).click();

	// As in eCamp: a block in the calendar is the activity, and clicking it
	// goes straight to its page — no detour through the list.
	await page
		.getByRole('button', { name: /Birchermüesli/ })
		.first()
		.click();
	await expect(page).toHaveURL(/\/menu\/\d+\/zmorge/);
	await expect(page.getByRole('heading', { name: 'Birchermüesli' })).toBeVisible();

	// And back goes back to the calendar, not to the list: the arrow returns
	// you where you came from.
	await page.getByRole('button', { name: 'Zurück zum Menüplan' }).click();
	await expect(page).toHaveURL(/\/kalender/);
});

test('Ein Menü rechnet selbst, und die Blöcke lassen sich umstellen', async ({ page }) => {
	await seedCamp(page);
	await page.goto('/menu/0/zmorge');

	// The cooking start is filled in, not asked for: eaten at 07:30, 24
	// minutes of preparation and a quarter of an hour of air.
	await expect(page.getByLabel('Kochbeginn')).toHaveValue('06:51');

	// The colour carries the recipe's answer as its value. There is no
	// «Automatisch» to choose — the default is already in the field.
	const colour = page.getByLabel('Farbe');
	await expect(colour).toHaveValue('vegi');
	await expect(colour.getByRole('option', { name: /Automatisch/ })).toHaveCount(0);

	// A block can be thrown off the page and brought back, as in eCamp.
	await expect(page.getByRole('heading', { name: 'Zutaten' })).toBeVisible();
	await page.getByRole('button', { name: 'Zutaten entfernen' }).click();
	await expect(page.getByRole('heading', { name: 'Zutaten' })).toHaveCount(0);
	await page.getByRole('button', { name: '+ Zutaten' }).click();
	await expect(page.getByRole('heading', { name: 'Zutaten' })).toBeVisible();

	// Removing and adding back put Zutaten at the end, so the order is now
	// Personen, Zubereitung, Notizen, Zutaten. One push up swaps Notizen
	// with the block above it, and the default restores all four.
	const headings = page.locator('section.ec-card h2');
	await expect(headings).toHaveText(['Personen & Zeit', 'Zubereitung', 'Notizen', 'Zutaten']);
	await page.getByRole('button', { name: 'Notizen nach oben' }).click();
	await expect(headings).toHaveText(['Personen & Zeit', 'Notizen', 'Zubereitung', 'Zutaten']);
	await page.getByRole('button', { name: 'Standard wiederherstellen' }).click();
	await expect(headings).toHaveText(['Personen & Zeit', 'Zutaten', 'Zubereitung', 'Notizen']);
});

test('Ein Block lässt sich an seinen Platz ziehen', async ({ page }) => {
	await seedCamp(page);
	await page.goto('/menu/0/zmorge');

	const headings = page.locator('section.ec-card h2');
	await expect(headings).toHaveText(['Personen & Zeit', 'Zutaten', 'Zubereitung', 'Notizen']);

	// Drag the last block by its handle onto the second one. Dragged up, it
	// lands before the block it was dropped on.
	//
	// Dispatched rather than mouse-driven: Chromium under Playwright turns
	// a held mouse button into mouse events, not into HTML's drag protocol,
	// so dragTo() never reaches an ondragstart. These are the same events a
	// real drag delivers, in the same order.
	const transfer = await page.evaluateHandle(() => new DataTransfer());
	const handle = page.getByTitle('Ziehen, um den Block zu verschieben').nth(3);
	const target = page.locator('section.ec-card').filter({ hasText: 'Zutaten' }).first();
	await handle.dispatchEvent('dragstart', { dataTransfer: transfer });
	await target.dispatchEvent('dragover', { dataTransfer: transfer });
	await target.dispatchEvent('drop', { dataTransfer: transfer });
	await expect(headings).toHaveText(['Personen & Zeit', 'Notizen', 'Zutaten', 'Zubereitung']);

	// And it stays: the arrangement is the meal's own, not the page's.
	await page.reload();
	await expect(headings).toHaveText(['Personen & Zeit', 'Notizen', 'Zutaten', 'Zubereitung']);
});

test('Die Tagesübersicht führt zum nächsten Menü', async ({ page }) => {
	await seedCamp(page);
	await page.goto('/menu/0/zmorge');

	// eCamp's Tagesübersicht, meal for activity: the day beside the page.
	const sidebar = page.getByRole('complementary');
	await expect(sidebar.getByText('Tagesübersicht')).toBeVisible();
	await sidebar.getByRole('button', { name: /Pastasalat/ }).click();
	await expect(page).toHaveURL(/\/menu\/0\/zmittag/);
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
	await page.goto('/admin');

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

test('a recipe can be adjusted for this meal without touching the library', async ({
	page,
	context
}) => {
	await signIn(context);
	await seedCamp(page);

	await page.goto('/menu/0/zmittag');
	const first = page.getByRole('row').nth(1);
	const amountBefore = await first.locator('td').first().innerText();

	await page.getByRole('button', { name: 'Rezept anpassen' }).click();
	const perPerson = page.getByLabel(/Menge pro Person/).first();
	const was = Number(await perPerson.inputValue());
	await perPerson.fill(String(was * 2));
	await perPerson.blur();

	// The scaled column follows the edit, and the meal is marked as this
	// camp's own version.
	await expect(first.locator('td').first()).not.toHaveText(amountBefore);
	await expect(page.getByText('Für dieses Lager angepasst')).toBeVisible();

	// It survives a reload, and the library is untouched: the recipe page
	// still lists no recipe of our own.
	await page.reload();
	await expect(page.getByText('Für dieses Lager angepasst')).toBeVisible();
	await page.goto('/rezepte');
	await page.getByLabel('Art').selectOption('eigene');
	await expect(page.getByText('Kein Rezept passt zur Suche.')).toBeVisible();

	// Restoring the original puts it back.
	await page.goto('/menu/0/zmittag');
	await page.getByRole('button', { name: 'Original wiederherstellen' }).click();
	await expect(page.getByRole('row').nth(1).locator('td').first()).toHaveText(amountBefore);
});

test('Ein Menü lässt sich im Kalender überall hinziehen', async ({ page }) => {
	await seedCamp(page);
	await page.goto('/kalender');

	// One drop target per day, and one button per meal that has a dish — so
	// counting buttons per column says whether a meal arrived or left.
	const columns = page.locator('[data-column]');
	const blocksIn = (day: number) => columns.nth(day).locator('button.ec-block');
	expect(await columns.count()).toBeGreaterThan(1);

	const before = { first: await blocksIn(0).count(), second: await blocksIn(1).count() };
	expect(before.first).toBeGreaterThan(0);

	// The afternoon: the template plans no Zvieri, so this is an hour with
	// nothing in it, which is the case the old grid could not drop onto.
	const target = columns.nth(1);
	const box = await target.boundingBox();
	if (!box) throw new Error('Die zweite Tagesspalte ist nicht sichtbar.');

	// Dispatched rather than mouse-driven: a held mouse button in Chromium is
	// not HTML's drag protocol, so Playwright's mouse cannot start a drag.
	const moved = blocksIn(0).first();
	const grabbed = await moved.boundingBox();
	if (!grabbed) throw new Error('Der erste Block ist nicht sichtbar.');
	const transfer = await page.evaluateHandle(() => new DataTransfer());
	const at = { clientX: box.x + box.width / 2, clientY: box.y + (15.75 - 6) * 44 };
	await moved.dispatchEvent('dragstart', {
		dataTransfer: transfer,
		clientX: grabbed.x + 4,
		clientY: grabbed.y + 2
	});
	await target.dispatchEvent('dragover', { dataTransfer: transfer, ...at });
	await target.dispatchEvent('drop', { dataTransfer: transfer, ...at });

	// It left the first day and landed on the second, rather than swapping
	// with whatever block happened to be under the cursor.
	await expect(blocksIn(0)).toHaveCount(before.first - 1);
	await expect(blocksIn(1)).toHaveCount(before.second + 1);

	// And it is at the time it was dropped at, not in the slot's usual band:
	// that is the whole point of dragging it there.
	await expect(columns.nth(1).locator('button.ec-block[title*="15:4"]')).toHaveCount(1);
});

test('Ein Menü lässt sich am selben Tag auf eine andere Zeit schieben', async ({ page }) => {
	await seedCamp(page);
	await page.goto('/kalender');

	const column = page.locator('[data-column]').first();
	const box = await column.boundingBox();
	if (!box) throw new Error('Die erste Tagesspalte ist nicht sichtbar.');
	const before = await column.locator('button.ec-block').count();

	const moved = column.locator('button.ec-block').first();
	const grabbed = await moved.boundingBox();
	if (!grabbed) throw new Error('Der erste Block ist nicht sichtbar.');
	const transfer = await page.evaluateHandle(() => new DataTransfer());
	const at = { clientX: box.x + box.width / 2, clientY: box.y + (10.5 - 6) * 44 };
	await moved.dispatchEvent('dragstart', {
		dataTransfer: transfer,
		clientX: grabbed.x + 4,
		clientY: grabbed.y + 2
	});
	await column.dispatchEvent('dragover', { dataTransfer: transfer, ...at });
	await column.dispatchEvent('drop', { dataTransfer: transfer, ...at });

	// Nothing came or went: the same meal simply happens at another hour.
	await expect(column.locator('button.ec-block')).toHaveCount(before);
	// On the quarter hour: the drop was at 10:30 less a couple of pixels of
	// grab, and times snap to fifteen minutes as they do in eCamp.
	await expect(column.locator('button.ec-block[title*="10:30"]')).toHaveCount(1);
});

test('Der Einkauf lässt sich auf eigene Listen verteilen', async ({ page }) => {
	await seedCamp(page);
	await page.goto('/einkauf');
	await page.getByRole('button', { name: '👥 Nach Liste' }).click();

	// Nothing is handed out yet, so there is exactly one heading: the plain
	// shopping list, which is what a camp that never touches this still sees.
	const headings = page.locator('section.ec-card h2');
	await expect(headings).toHaveText(['🛒 Einkaufsliste']);

	await page.locator('#neue-liste').fill('Getränke');
	await page.getByRole('button', { name: 'Hinzufügen' }).click();

	// Still one heading: a list nobody has put anything on gets none.
	await expect(headings).toHaveText(['🛒 Einkaufsliste']);

	const rows = page.locator('select[aria-label^="Liste für"]');
	const before = await rows.count();
	await rows.first().selectOption({ label: 'Getränke' });

	await expect(headings).toHaveText(['📋 Getränke', '🛒 Einkaufsliste']);
	await expect(rows).toHaveCount(before);

	// And it survives a reload: who fetches what belongs to the camp, not to
	// this visit to the page.
	await page.reload();
	await page.getByRole('button', { name: '👥 Nach Liste' }).click();
	await expect(headings).toHaveText(['📋 Getränke', '🛒 Einkaufsliste']);
});

test('Die Dauer eines Menüs lässt sich an der Unterkante ziehen', async ({ page }) => {
	await seedCamp(page);
	await page.goto('/kalender');

	const column = page.locator('[data-column]').first();
	const block = column.locator('button.ec-block').first();
	const before = await block.boundingBox();
	if (!before) throw new Error('Der erste Block ist nicht sichtbar.');

	// The handle sits on the block's lower edge, two pixels proud of it.
	const handle = column.locator('[role="slider"]').first();
	await handle.hover();
	await page.mouse.down();
	await page.mouse.move(before.x + before.width / 2, before.y + before.height + 88, { steps: 6 });
	await page.mouse.up();

	const after = await block.boundingBox();
	if (!after) throw new Error('Der Block ist nach dem Ziehen verschwunden.');
	expect(after.height).toBeGreaterThan(before.height + 40);

	// Two hours longer means two hours later, and the label says so.
	await expect(block).toHaveAttribute('title', /· 07:30 – 10:\d\d/);
});

test('Ein Klick auf eine leere Stunde legt dort ein Menü an', async ({ page }) => {
	await seedCamp(page);
	await page.goto('/kalender');

	const column = page.locator('[data-column]').first();
	const box = await column.boundingBox();
	if (!box) throw new Error('Die erste Tagesspalte ist nicht sichtbar.');

	// 15:30 — the template plans no Zvieri, so the grid is empty there.
	await page.mouse.click(box.x + box.width / 2, box.y + (15.5 - 6) * 44);

	// The meal's own page opens, so a dish can be picked: an empty slot is
	// not drawn, and a click that showed nothing would look broken.
	await expect(page).toHaveURL(/\/menu\/0\/zvieri$/);
});

test('Der Filter im Kalender blendet aus, was nicht passt', async ({ page }) => {
	await seedCamp(page);
	await page.goto('/kalender');

	const blocks = page.locator('button.ec-block');
	const before = await blocks.count();
	expect(before).toBeGreaterThan(0);

	await page.getByRole('button', { name: 'Filter' }).click();
	await page.getByLabel('Art').selectOption({ label: 'Vegan' });

	// Fewer blocks, and every one of them green — the filter hides rather
	// than greys, so what is left is the answer.
	const after = await blocks.count();
	expect(after).toBeLessThan(before);
	expect(after).toBeGreaterThan(0);

	await page.getByRole('button', { name: 'Filter aufheben' }).click();
	await expect(blocks).toHaveCount(before);
});
