<script lang="ts">
	/**
	 * One meal, in full — the counterpart to eCamp's activity detail page.
	 *
	 * The list is for picking; this is where a meal is actually planned. It is
	 * the only editor: the dish, the colour, the head count, the time, who
	 * cooks and what still has to be bought all live here, so there is one
	 * place a change can go wrong instead of three.
	 *
	 * The ingredient list is computed, not typed. It is the same scaling the
	 * shopping list uses, shown per dish — a cook standing at the kettle needs
	 * the amount for *this* meal, not the camp's total order.
	 */
	import type { Snippet } from 'svelte';
	import { browser } from '$app/environment';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { ensurePlan, session } from '$lib/stores/session.svelte';
	import { MENU_SLOTS, SLOT_LABELS, recipesForSlot } from '$lib/menu/plan';
	import { loadCustomRecipes, saveCustomRecipes } from '$lib/recipes/storage';
	import type { Recipe } from '$lib/recipes/types';
	import { baseQuantity } from '$lib/quantities/data';
	import {
		MEAL_STATUSES,
		MEAL_TAGS,
		effectiveTag,
		mealRecipe,
		STATUS_LABELS,
		TAG_LABELS,
		TAG_STYLES,
		readMeta,
		writeMeta,
		type MealStatus,
		type MealTag
	} from '$lib/menu/meta';
	import { groupsForMeal } from '$lib/menu/portions';
	import { buildDayViews, mealOrdinal } from '../../days';
	import { ruleHitsFor } from '$lib/menu/autoplan';
	import DaySidebar from './DaySidebar.svelte';
	import {
		BLOCK_HINTS,
		BLOCK_ICONS,
		BLOCK_LABELS,
		addBlock,
		blocksOf,
		missingBlocks,
		moveBlock,
		removeBlock,
		reorderBlock,
		type BlockId
	} from '$lib/menu/blocks';
	import { START_BUFFER_MIN, formatMealTime, mealTimeFor, suggestedStart } from '$lib/menu/times';
	import { mealDietStatus, vegiShare } from '$lib/menu/diet';
	import { recipeFit } from '$lib/menu/fit';
	import { scaleRecipe } from '$lib/recipes/scale';
	import { evaluateMeal } from '$lib/allergens/evaluate';
	import { allergenLabel } from '$lib/allergens/data';
	import { habitLabel } from '$lib/diet/habits';
	import { checkEquipment } from '$lib/quantities/kessel';
	import { totalHeadcount } from '$lib/quantities/scale';
	import { initialsOf, memberLabel } from '$lib/members';
	import { formatAmount } from '$lib/format';
	import type { MealSlot } from '$lib/rules/types';

	const ctx = session.context;

	const dayIndex = $derived(Number.parseInt(page.params.day ?? '', 10));
	const slot = $derived(page.params.slot as MealSlot);
	const valid = $derived(
		Number.isInteger(dayIndex) &&
			dayIndex >= 0 &&
			(MENU_SLOTS as readonly string[]).includes(slot) &&
			dayIndex < (session.program?.days.length ?? 0)
	);

	$effect(() => {
		if (session.program) ensurePlan();
	});

	const meta = $derived(readMeta(session.plan, dayIndex, slot));
	const rid = $derived(session.plan?.days[dayIndex]?.slots[slot] ?? null);
	// The camp's own version if it edited one here, the library's otherwise.
	const recipe = $derived(rid ? (mealRecipe(meta, rid) ?? null) : null);

	/** Whether this meal is cooked from a version only this camp has. */
	const edited = $derived(meta.recipe !== null);

	/**
	 * Editing a recipe here changes *this meal*.
	 *
	 * A kitchen adjusts a recipe to its camp — more garlic, no nuts because
	 * of TN-07, half the chilli because the Wölfe are coming. Writing that
	 * back to the library would carry this camp's quirks into every camp
	 * after it. So the first edit takes a copy; «Auch ins Rezept übernehmen»
	 * is a separate, deliberate act.
	 */
	function editRecipe(change: (draft: Recipe) => void) {
		const base = recipe;
		if (!base) return;
		const draft = structuredClone($state.snapshot(base)) as Recipe;
		change(draft);
		patch({ recipe: draft });
	}

	function setIngredient(index: number, field: 'name' | 'amountPerPerson', value: string) {
		editRecipe((draft) => {
			const ing = draft.ingredients[index];
			if (!ing) return;
			if (field === 'name') ing.name = value.slice(0, 80);
			else {
				const n = Number(value.replace(',', '.'));
				if (Number.isFinite(n) && n >= 0) {
					ing.amountPerPerson = n;
					// A per-person amount typed here wins over the built-in
					// base quantity, or the number would simply not take.
					delete ing.baseKey;
				}
			}
		});
	}

	function dropIngredient(index: number) {
		editRecipe((draft) => void draft.ingredients.splice(index, 1));
	}

	function addIngredient() {
		editRecipe((draft) =>
			draft.ingredients.push({
				name: '',
				amountPerPerson: 50,
				unit: 'g',
				dietClass: 'neutral',
				allergens: [],
				perishability: 'lagerfaehig'
			})
		);
	}

	function setSteps(text: string) {
		editRecipe((draft) => {
			draft.steps = text
				.split('\n')
				.map((line) => line.trim())
				.filter(Boolean);
		});
	}

	/** Throws this camp's version away and goes back to the library's. */
	function resetRecipe() {
		patch({ recipe: null });
	}

	/**
	 * Promotes this camp's version into the library, for every camp after.
	 *
	 * Kept separate and explicit: «das Rezept ist hier besser geworden» and
	 * «das passt zu diesem Lager» look identical while you are typing, and
	 * only the cook knows which one it was.
	 */
	let promoted = $state(false);

	/** Whether the recipe blocks are showing fields instead of text. */
	let editingRecipe = $state(false);

	/**
	 * Opens the fields, taking the camp's copy first.
	 *
	 * The copy is *flattened*: a built-in ingredient may carry a `baseKey`
	 * instead of an amount (`teigwaren` → 110 g/Pers.), and an empty field
	 * showing «0» that silently drops the quantity on save is worse than no
	 * editing at all.
	 */
	function startEditing() {
		if (!recipe) return;
		if (!edited) {
			const draft = structuredClone($state.snapshot(recipe)) as Recipe;
			for (const ing of draft.ingredients) {
				if (!ing.baseKey) continue;
				const base = baseQuantity(ing.baseKey);
				if (base) {
					ing.amountPerPerson = base.amount;
					ing.unit = base.unit;
				}
				delete ing.baseKey;
			}
			patch({ recipe: draft });
		}
		editingRecipe = true;
	}
	function promoteRecipe() {
		const own = meta.recipe;
		if (!own) return;
		const library = loadCustomRecipes();
		saveCustomRecipes([...library.filter((r) => r.id !== own.id), own]);
		promoted = true;
	}
	const options = $derived(valid ? recipesForSlot(slot) : []);

	const heads = $derived(totalHeadcount(ctx.groups));
	const persons = $derived(meta.persons ?? heads);
	const vegi = $derived(vegiShare(ctx.diet.vegetarisch, ctx.diet.vegan, heads));

	/** The dish scaled for the people eating *this* meal, not the whole camp. */
	const scaled = $derived.by(() => {
		if (!recipe) return null;
		return scaleRecipe(recipe, {
			groups: groupsForMeal(ctx.groups, meta.persons),
			activity: ctx.activity,
			diet: ctx.diet,
			isFirstDay: dayIndex === 0
		});
	});

	const allergens = $derived(
		scaled
			? evaluateMeal(
					scaled.ingredients.map((x) => ({ name: x.name, allergens: x.allergens })),
					ctx.allergies
				)
			: null
	);
	const equip = $derived(scaled ? checkEquipment(scaled.cooking, ctx.equipment) : []);
	const fit = $derived(recipe ? recipeFit(recipe, ctx.allergies) : null);
	const diet = $derived(recipe ? mealDietStatus(recipe, vegi) : null);

	const servedAt = $derived(
		valid ? formatMealTime(mealTimeFor(session.program?.days[dayIndex], slot)) : null
	);
	const dayDate = $derived(session.program?.days[dayIndex]?.date ?? null);

	const tag = $derived(effectiveTag(meta, diet?.profile ?? null));

	/** Preparation time for the whole batch, the number a cook plans backwards from. */
	const prepMinutes = $derived(
		recipe
			? Math.round(recipe.cooking.ruestBasisMin + recipe.cooking.ruestProPortionMin * persons)
			: 0
	);

	/** Position within the day, for the `1.2` numbering eCamp prints. */
	const ordinal = $derived(mealOrdinal(session.plan, dayIndex, slot));

	/**
	 * When to start cooking, counted back from when it is eaten.
	 *
	 * Prefilled rather than suggested in prose: a field a cook has to work
	 * out for themselves is a field that stays empty. They can still type
	 * over it, and then their time is the one that is kept.
	 */
	const servedStart = $derived(mealTimeFor(session.program?.days[dayIndex], slot)?.start ?? null);
	const suggestedStartAt = $derived(suggestedStart(servedStart, prepMinutes));
	const startsAt = $derived(meta.startsAt ?? suggestedStartAt);

	/** The blocks this meal shows, and the ones it could show. */
	const blocks = $derived(blocksOf(meta.blocks));
	const spare = $derived(missingBlocks(blocks));

	/** The day around this meal, for the overview beside it. */
	const dayView = $derived(
		buildDayViews(
			session.program,
			session.plan,
			ctx,
			session.program ? ruleHitsFor(session.program) : []
		)[dayIndex]
	);

	/** Who is already responsible, and who is still free to be added. */
	const cooks = $derived(session.members.filter((m) => meta.cooks.includes(m.accountId)));
	const free = $derived(session.members.filter((m) => !meta.cooks.includes(m.accountId)));

	function patch(change: Parameters<typeof writeMeta>[3]) {
		if (session.plan) writeMeta(session.plan, dayIndex, slot, change);
	}

	function setDish(next: string) {
		if (session.plan) session.plan.days[dayIndex].slots[slot] = next || null;
	}

	function toggleCook(id: string) {
		const next = meta.cooks.includes(id) ? meta.cooks.filter((c) => c !== id) : [...meta.cooks, id];
		patch({ cooks: next });
	}

	/**
	 * Rearranging stores the whole order, including the parts that match the
	 * default — `sanitizeBlocks` collapses it back to `null` when a meal
	 * ends up with the default order again, so nothing is kept for nothing.
	 */
	function arrange(next: BlockId[]) {
		patch({ blocks: next });
	}

	/**
	 * Dragging a block by its handle, as eCamp drags one.
	 *
	 * The handle is the drag source rather than the whole block: a block
	 * holds inputs and a table, and making all of that draggable turns
	 * selecting a word in the notes into a drag. The arrow buttons stay —
	 * they are the same move for a keyboard, and for a touch screen where
	 * HTML's drag never fires at all.
	 */
	let dragId = $state<BlockId | null>(null);
	let overId = $state<BlockId | null>(null);

	function dragStart(event: DragEvent, id: BlockId) {
		dragId = id;
		event.dataTransfer?.setData('text/plain', id);
		if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
		// Drag the whole block, not the six dots that started it.
		const section = (event.currentTarget as HTMLElement).closest('section');
		if (section) event.dataTransfer?.setDragImage(section, 24, 24);
	}

	function dragOver(event: DragEvent, id: BlockId) {
		if (!dragId || dragId === id) return;
		// Without this the drop never happens: the default is "refuse".
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
		overId = id;
	}

	function drop(event: DragEvent, id: BlockId) {
		event.preventDefault();
		if (dragId && dragId !== id) arrange(reorderBlock(blocks, dragId, id));
		dragEnd();
	}

	function dragEnd() {
		dragId = null;
		overId = null;
	}

	function setPersons(value: string) {
		const n = Number.parseInt(value, 10);
		patch({ persons: Number.isFinite(n) && n > 0 && n !== heads ? n : null });
	}

	/**
	 * Back to wherever this meal was opened from.
	 *
	 * A meal is reached from the list and from the calendar, and landing in
	 * the list after clicking a block in the calendar is losing your place.
	 * So: step back through history when there is a step to take, and fall
	 * back to the list only for a meal opened from a bookmark or a link.
	 */
	function back() {
		if (browser && history.length > 1) history.back();
		else void goto(resolve('/menu'));
	}
</script>

<svelte:head><title>{recipe?.name ?? 'Menü'} – Lagerküchen-Planer</title></svelte:head>

<div class="mx-auto max-w-[1400px] px-4 py-6">
	{#if !session.program || !valid}
		<div class="ec-card p-6">
			<h1 class="font-semibold text-gray-900">Dieses Menü gibt es nicht</h1>
			<p class="mt-1 text-sm text-gray-600">
				Der Tag oder die Mahlzeit passt nicht zum importierten Programm.
			</p>
			<a class="ec-btn ec-btn--primary mt-4 inline-block" href={resolve('/menu')}>Zum Menüplan</a>
		</div>
	{:else}
		<!--
			The day beside the meal, as eCamp puts its Tagesübersicht beside an
			open activity: what comes before and after, one click away.
		-->
		<div class="flex gap-5">
			<DaySidebar day={dayView} current={slot} />

			<div class="min-w-0 flex-1">
				<!--
			The header of eCamp's activity page, meal for activity: back arrow,
			number, category badge, title — then a row with the facts on the
			left and the fields that change them on the right.
		-->
				<div class="ec-card">
					<div class="flex flex-wrap items-center gap-3 border-b border-gray-100 px-4 py-3">
						<button
							class="rounded-full px-2 py-1 text-lg text-gray-500 hover:bg-gray-100"
							aria-label="Zurück zum Menüplan"
							onclick={back}>←</button
						>
						<span class="text-sm font-semibold text-gray-500 tabular-nums">
							{dayIndex + 1}.{ordinal}
						</span>
						<span class="ec-cat ec-cat--ES">ES</span>
						<h1 class="min-w-0 flex-1 truncate text-lg font-semibold text-gray-900">
							{recipe?.name ?? SLOT_LABELS[slot]}
						</h1>
						<span class="rounded-full px-2 py-0.5 text-xs font-medium {TAG_STYLES[tag].chip}">
							{TAG_LABELS[tag]}
						</span>
					</div>

					<div class="grid gap-5 px-4 py-4 lg:grid-cols-[auto_1fr]">
						<!-- The facts, as eCamp lists Nr./Dauer/Zeitpunkt. -->
						<dl class="flex flex-wrap gap-x-8 gap-y-2 text-sm">
							<div>
								<dt class="text-xs text-gray-500">Nr.</dt>
								<dd class="font-medium text-gray-900 tabular-nums">{dayIndex + 1}.{ordinal}</dd>
							</div>
							<div>
								<dt class="text-xs text-gray-500">Mahlzeit</dt>
								<dd class="font-medium text-gray-900">{SLOT_LABELS[slot]}</dd>
							</div>
							<div>
								<dt class="text-xs text-gray-500">Zeitpunkt</dt>
								<dd class="font-medium text-ec-primary">
									Tag {dayIndex + 1}{servedAt ? `, ${servedAt}` : ''}
								</dd>
								<dd class="text-xs text-gray-400">{dayDate ?? 'ohne Datum'}</dd>
							</div>
							<div>
								<dt class="text-xs text-gray-500">Rüsten &amp; Kochen</dt>
								<dd class="font-medium text-ec-primary">
									{recipe ? `ca. ${prepMinutes} Min.` : '—'}
								</dd>
							</div>
						</dl>

						<!-- And the fields that change them, as eCamp puts Ort/Status/Verantwortlich. -->
						<div class="grid gap-3 sm:grid-cols-2">
							<label class="text-sm text-gray-600">
								Gericht
								<select
									class="mt-0.5 w-full rounded-lg border-gray-300 text-sm"
									value={rid ?? ''}
									onchange={(e) => setDish(e.currentTarget.value)}
								>
									<option value="">— kein Gericht —</option>
									{#each options as r (r.id)}<option value={r.id}>{r.name}</option>{/each}
								</select>
							</label>

							<label class="text-sm text-gray-600">
								Status
								<select
									class="mt-0.5 w-full rounded-lg border-gray-300 text-sm"
									value={meta.status}
									onchange={(e) => patch({ status: e.currentTarget.value as MealStatus })}
								>
									{#each MEAL_STATUSES as st (st)}<option value={st}>{STATUS_LABELS[st]}</option
										>{/each}
								</select>
							</label>

							<label class="text-sm text-gray-600">
								Verantwortlich
								<select
									class="mt-0.5 w-full rounded-lg border-gray-300 text-sm"
									value=""
									disabled={free.length === 0}
									onchange={(e) => {
										toggleCook(e.currentTarget.value);
										e.currentTarget.value = '';
									}}
								>
									<option value="">
										{#if session.members.length === 0}
											Niemand auf dem Lager
										{:else if free.length === 0}
											Alle eingetragen
										{:else}
											Person hinzufügen …
										{/if}
									</option>
									{#each free as member (member.accountId)}
										<option value={member.accountId}>{memberLabel(member)}</option>
									{/each}
								</select>
								<span class="mt-1.5 flex flex-wrap gap-1.5">
									{#each cooks as cook (cook.accountId)}
										<button
											type="button"
											class="flex items-center gap-1.5 rounded-full border border-ec-primary bg-ec-primary/10 py-0.5 pr-2 pl-0.5 text-sm text-gray-900"
											title="{memberLabel(cook)} entfernen"
											onclick={() => toggleCook(cook.accountId)}
										>
											<span class="ec-avatar ec-avatar--sm">{initialsOf(memberLabel(cook))}</span>
											{memberLabel(cook)}
											<span aria-hidden="true" class="text-gray-400">×</span>
										</button>
									{/each}
									{#if cooks.length === 0}
										<span class="text-xs text-gray-400">
											Noch niemand.
											<a class="text-ec-primary hover:underline" href={resolve('/admin')}
												>Lagerteam pflegen</a
											>
										</span>
									{/if}
								</span>
							</label>

							<label class="text-sm text-gray-600">
								Farbe
								<select
									class="mt-0.5 w-full rounded-lg border-gray-300 text-sm"
									value={tag}
									onchange={(e) => patch({ tag: e.currentTarget.value as MealTag })}
								>
									{#each MEAL_TAGS as t (t)}<option value={t}>{TAG_LABELS[t]}</option>{/each}
								</select>
								<span class="mt-1 flex items-center gap-1.5 text-xs text-gray-400">
									<span class="h-2.5 w-2.5 rounded-full {TAG_STYLES[tag].swatch}"></span>
									{meta.tag ? 'Selbst gewählt' : 'Aus dem Rezept übernommen'}
								</span>
							</label>
						</div>
					</div>
				</div>

				<!--
			Kapitel 7.2: an anaphylaxis warning is not dismissable. It sits
			above the blocks and outside them, so that rearranging the page —
			or throwing the ingredient block off it — can never be the thing
			that hides who cannot eat this.
		-->
				{#if (allergens?.anaphylaxisWarnings.length ?? 0) > 0 || (fit?.conflicts.length ?? 0) > 0}
					<section class="ec-card mt-5 overflow-hidden">
						{#each allergens?.anaphylaxisWarnings ?? [] as warning, i (i)}
							<p class="bg-ec-error/5 px-4 py-3 text-sm font-medium text-ec-error">🚨 {warning}</p>
						{/each}
						{#if fit && fit.conflicts.length > 0}
							<div class="px-4 py-3">
								<h2 class="text-sm font-semibold text-gray-900">Wer das so nicht essen kann</h2>
								<ul class="mt-1 space-y-0.5 text-sm text-gray-700">
									{#each fit.conflicts as c (c.pseudonym)}
										<li>
											<strong>{c.pseudonym}</strong>:
											{[
												...c.allergens.map((a) => allergenLabel(a)),
												...c.habits.map((h) => habitLabel(h))
											].join(', ')}
											{#if c.offendingIngredients.length}
												<span class="text-gray-500"
													>— wegen {c.offendingIngredients.join(', ')}</span
												>
											{/if}
										</li>
									{/each}
								</ul>
							</div>
						{/if}
					</section>
				{/if}

				<div role="list" aria-label="Blöcke dieses Menüs">
					{#each blocks as id, i (id)}
						{#if id === 'personen'}
							{@render block(id, i, personen)}
						{:else if id === 'zutaten'}
							{@render block(id, i, zutaten)}
						{:else if id === 'zubereitung'}
							{@render block(id, i, zubereitung)}
						{:else if id === 'notizen'}
							{@render block(id, i, notizen)}
						{/if}
					{/each}
				</div>

				<!--
			What is not on the page, offered back — eCamp adds at the bottom.
			The row stays when there is nothing to add, because it is also
			where the page says that it can be rearranged at all.
		-->
				<div class="ec-card mt-5 flex flex-wrap items-center gap-2 px-4 py-3">
					{#if spare.length > 0}
						<span class="text-sm text-gray-500">Block hinzufügen:</span>
						{#each spare as id (id)}
							<button class="ec-btn ec-btn--outlined" onclick={() => arrange(addBlock(blocks, id))}>
								+ {BLOCK_LABELS[id]}
							</button>
						{/each}
					{:else}
						<span class="text-xs text-gray-400">
							Blöcke lassen sich am ⠿ ziehen, mit ↑ und ↓ verschieben und mit ✕ entfernen —
							entfernte kommen hier zurück.
						</span>
					{/if}
					{#if meta.blocks !== null}
						<button
							class="ec-btn ec-btn--text ml-auto text-xs"
							onclick={() => patch({ blocks: null })}
						>
							Standard wiederherstellen
						</button>
					{/if}
				</div>
			</div>
		</div>
	{/if}
</div>

<!--
	A block's frame: the title, what it is for, and the three things that can
	be done to it. Written once — four frames drifting apart is how a page
	stops looking like one page.
-->
{#snippet block(id: BlockId, index: number, body: Snippet)}
	<section
		class="ec-card mt-5 transition {dragId === id ? 'opacity-40' : ''} {overId === id
			? 'ring-2 ring-ec-primary'
			: ''}"
		role="listitem"
		ondragover={(e) => dragOver(e, id)}
		ondragleave={() => (overId === id ? (overId = null) : null)}
		ondrop={(e) => drop(e, id)}
	>
		<header class="group flex items-start gap-2.5 border-b border-gray-100 px-4 py-3">
			<span
				class="-ml-1 cursor-grab rounded px-1 py-0.5 text-gray-300 hover:bg-gray-100 hover:text-gray-500 active:cursor-grabbing"
				draggable="true"
				aria-hidden="true"
				title="Ziehen, um den Block zu verschieben"
				ondragstart={(e) => dragStart(e, id)}
				ondragend={dragEnd}
			>
				⠿
			</span>
			<svg
				width="18"
				height="18"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.6"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
				class="mt-0.5 shrink-0 text-gray-400"
			>
				<path d={BLOCK_ICONS[id]} />
			</svg>
			<div class="min-w-0 flex-1">
				<h2 class="font-semibold text-gray-900">{BLOCK_LABELS[id]}</h2>
				<p class="mt-0.5 text-xs text-gray-500">{BLOCK_HINTS[id]}</p>
			</div>
			<div
				class="flex shrink-0 items-center gap-0.5 opacity-45 transition-opacity group-hover:opacity-100 focus-within:opacity-100"
			>
				<button
					class="rounded px-1.5 py-0.5 text-gray-500 hover:bg-gray-100 disabled:opacity-30"
					disabled={index === 0}
					aria-label="{BLOCK_LABELS[id]} nach oben"
					onclick={() => arrange(moveBlock(blocks, id, -1))}>↑</button
				>
				<button
					class="rounded px-1.5 py-0.5 text-gray-500 hover:bg-gray-100 disabled:opacity-30"
					disabled={index === blocks.length - 1}
					aria-label="{BLOCK_LABELS[id]} nach unten"
					onclick={() => arrange(moveBlock(blocks, id, 1))}>↓</button
				>
				<button
					class="rounded px-1.5 py-0.5 text-gray-500 hover:bg-gray-100 hover:text-ec-error"
					aria-label="{BLOCK_LABELS[id]} entfernen"
					onclick={() => arrange(removeBlock(blocks, id))}>✕</button
				>
			</div>
		</header>
		{@render body()}
	</section>
{/snippet}

{#snippet personen()}
	<div class="px-4 py-4">
		<div class="grid gap-3 sm:grid-cols-2">
			<label class="text-sm text-gray-600">
				Anzahl Personen
				<input
					type="number"
					class="mt-0.5 w-full rounded-lg border-gray-300 text-sm"
					min="1"
					max="2000"
					value={persons}
					onchange={(e) => setPersons(e.currentTarget.value)}
				/>
				{#if meta.persons === null}
					<span class="text-xs text-gray-400">Ganzes Lager ({heads})</span>
				{:else}
					<button class="ec-btn ec-btn--text text-xs" onclick={() => patch({ persons: null })}
						>Auf ganzes Lager zurücksetzen</button
					>
				{/if}
			</label>
			<label class="text-sm text-gray-600">
				Kochbeginn
				<input
					type="time"
					class="mt-0.5 w-full rounded-lg border-gray-300 text-sm"
					value={startsAt ?? ''}
					onchange={(e) => patch({ startsAt: e.currentTarget.value || null })}
				/>
				<span class="text-xs text-gray-400">
					{#if meta.startsAt}
						Selbst gesetzt{#if suggestedStartAt}
							· Vorschlag {suggestedStartAt}{/if}
					{:else if suggestedStartAt}
						Gerechnet: {prepMinutes} Min. Rüsten + {START_BUFFER_MIN} Min. Puffer vor {servedAt}
					{:else}
						Das Programm nennt keine Zeit
					{/if}
				</span>
			</label>
		</div>
		{#if recipe}
			<p class="mt-3 text-sm text-gray-600">
				Rüsten und Kochen: <strong>ca. {prepMinutes} Min.</strong> ·
				{recipe.cooking.kochstellen} Kochstelle{recipe.cooking.kochstellen === 1 ? '' : 'n'}
				{recipe.cooking.brauchtOfen ? ' · braucht einen Ofen' : ''}
			</p>
		{/if}
		{#each equip as w, i (i)}
			<p class="mt-2 text-sm text-amber-800">⚠️ {w.message}</p>
		{/each}
	</div>
{/snippet}

{#snippet zutaten()}
	<!--
		The recipe is editable where it is read.

		A kitchen that spots «das reicht nie für 31» reads it here, at the
		stove, and had to go to the Rezepte page to change it — which changed
		it for every camp after, too. Now it changes here, for this meal, and
		carrying it into the library is a separate button.
	-->
	{#if recipe}
		<div class="flex flex-wrap items-center gap-2 border-b border-gray-50 px-4 py-2">
			<button
				class="ec-btn ec-btn--text text-xs"
				onclick={() => (editingRecipe ? (editingRecipe = false) : startEditing())}
				>{editingRecipe ? '✓ Fertig' : '✎ Rezept anpassen'}</button
			>
			{#if edited}
				<span class="rounded-full bg-ec-primary/10 px-2 py-0.5 text-xs text-ec-primary"
					>Für dieses Lager angepasst</span
				>
				<button class="ec-btn ec-btn--text text-xs" onclick={promoteRecipe} disabled={promoted}
					>{promoted ? 'Im Rezept gespeichert ✓' : 'Auch ins Rezept übernehmen'}</button
				>
				<button class="ec-btn ec-btn--text text-xs text-ec-error" onclick={resetRecipe}
					>Original wiederherstellen</button
				>
			{/if}
		</div>
	{/if}
	{#if !scaled}
		<p class="px-4 py-6 text-sm text-gray-500">
			Noch kein Gericht gewählt — darum auch keine Zutaten.
		</p>
	{:else}
		<table class="ec-table">
			<thead>
				<tr>
					<th class="w-32 text-right">Menge</th>
					<th>Zutat</th>
					<th class="w-1/3">Allergene</th>
				</tr>
			</thead>
			<tbody>
				{#each scaled.ingredients as ing, i (i)}
					<tr>
						<td class="text-right font-medium tabular-nums">{formatAmount(ing.amount, ing.unit)}</td
						>
						<td>
							{#if editingRecipe && recipe}
								<input
									class="w-full rounded border-gray-300 py-1 text-sm"
									aria-label="Zutat {i + 1}"
									value={recipe.ingredients[i]?.name ?? ing.name}
									onchange={(e) => setIngredient(i, 'name', e.currentTarget.value)}
								/>
							{:else}
								{ing.name}
							{/if}
						</td>
						{#if editingRecipe && recipe}
							<td class="whitespace-nowrap">
								<input
									class="w-24 rounded border-gray-300 py-1 text-right text-sm tabular-nums"
									type="number"
									min="0"
									step="any"
									aria-label="Menge pro Person für {ing.name}"
									value={recipe.ingredients[i]?.amountPerPerson ?? 0}
									onchange={(e) => setIngredient(i, 'amountPerPerson', e.currentTarget.value)}
								/>
								<span class="text-xs text-gray-400">{ing.unit}/Pers.</span>
								<button
									class="ml-1 px-1 text-gray-300 hover:text-ec-error"
									title="Zutat entfernen"
									onclick={() => dropIngredient(i)}>✕</button
								>
							</td>
						{:else}
							<td class="text-xs text-gray-500">
								{ing.allergens.map((a) => allergenLabel(a)).join(', ') || '—'}
							</td>
						{/if}
					</tr>
				{/each}
			</tbody>
		</table>
		{#if editingRecipe}
			<div class="flex flex-wrap items-center gap-3 px-4 py-3">
				<button class="ec-btn ec-btn--outlined text-xs" onclick={addIngredient}>+ Zutat</button>
				<p class="text-xs text-gray-400">
					Mengen gelten pro Person; die Tabelle rechnet auf {persons} hoch. Allergene übernimmt der Planer
					weiter aus dem Rezept.
				</p>
			</div>
		{/if}
	{/if}
{/snippet}

{#snippet zubereitung()}
	<div class="px-4 py-4">
		{#if recipe && editingRecipe}
			<textarea
				class="w-full rounded-lg border-gray-300 text-sm"
				rows={Math.max(4, recipe.steps.length + 1)}
				aria-label="Zubereitung"
				placeholder="Eine Zeile pro Schritt."
				value={recipe.steps.join('\n')}
				onchange={(e) => setSteps(e.currentTarget.value)}></textarea>
			<p class="mt-1 text-xs text-gray-400">Eine Zeile pro Schritt.</p>
		{:else if recipe}
			<ol class="list-decimal space-y-1 pl-5 text-sm text-gray-700">
				{#each recipe.steps as step, i (i)}<li>{step}</li>{/each}
			</ol>
		{:else}
			<p class="text-sm text-gray-500">Ohne Gericht gibt es auch keine Schritte.</p>
		{/if}
	</div>
{/snippet}

{#snippet notizen()}
	<div class="px-4 py-4">
		<textarea
			class="w-full rounded-lg border-gray-300 text-sm"
			rows="4"
			maxlength="4000"
			placeholder="Teig am Vorabend ansetzen. Zwiebeln schon am Morgen rüsten."
			aria-label="Notizen zu diesem Menü"
			value={meta.notes}
			onchange={(e) => patch({ notes: e.currentTarget.value })}></textarea>
		<p class="mt-1 text-xs text-gray-400">
			Keine Gesundheitsangaben hier eintragen — Allergien gehören ins Lager-Profil.
		</p>
	</div>
{/snippet}
