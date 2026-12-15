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
	import { browser } from '$app/environment';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { ensurePlan, session } from '$lib/stores/session.svelte';
	import { MENU_SLOTS, SLOT_LABELS, recipeById, recipesForSlot } from '$lib/menu/plan';
	import {
		MEAL_STATUSES,
		MEAL_TAGS,
		effectiveTag,
		STATUS_LABELS,
		TAG_LABELS,
		TAG_STYLES,
		readMeta,
		writeMeta,
		type MealStatus,
		type MealTag
	} from '$lib/menu/meta';
	import { groupsForMeal } from '$lib/menu/portions';
	import { mealOrdinal } from '../../days';
	import { formatMealTime, mealTimeFor } from '$lib/menu/times';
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
	const recipe = $derived(rid ? (recipeById(rid) ?? null) : null);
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
							{#each MEAL_STATUSES as st (st)}<option value={st}>{STATUS_LABELS[st]}</option>{/each}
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
							value={meta.tag ?? ''}
							onchange={(e) => patch({ tag: (e.currentTarget.value || null) as MealTag | null })}
						>
							<option value="">Automatisch ({TAG_LABELS[tag]})</option>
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

		<div class="mt-5">
			<!-- Personen & Zeit -->
			<section class="ec-card p-5">
				<h2 class="font-semibold text-gray-900">👥 Personen &amp; Zeit</h2>
				<p class="mt-0.5 text-xs text-gray-500">
					Wie viele hier essen und wann gekocht wird. Die Mengen unten folgen daraus.
				</p>
				<div class="mt-3 grid gap-3 sm:grid-cols-2">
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
							value={meta.startsAt ?? ''}
							onchange={(e) => patch({ startsAt: e.currentTarget.value || null })}
						/>
						<span class="text-xs text-gray-400">
							{#if servedAt}Gegessen wird {servedAt}{:else}Das Programm nennt keine Zeit{/if}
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
			</section>
		</div>

		<!-- Zutaten: a real list with amounts, not prose. -->
		<section class="ec-card mt-5">
			<header class="border-b border-gray-100 px-4 py-3">
				<h2 class="font-semibold text-gray-900">🥕 Zutaten</h2>
				<p class="mt-0.5 text-xs text-gray-500">
					Hochgerechnet auf {persons} Personen. Gleiche Rechnung wie im Einkauf.
				</p>
			</header>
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
						{#each scaled.ingredients as ing (ing.name)}
							<tr>
								<td class="text-right font-medium tabular-nums"
									>{formatAmount(ing.amount, ing.unit)}</td
								>
								<td>{ing.name}</td>
								<td class="text-xs text-gray-500">
									{ing.allergens.map((a) => allergenLabel(a)).join(', ') || '—'}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}
			<!--
				Kapitel 7.2: an anaphylaxis warning is not a hint. It is shown
				first, in its own block, and there is nothing to click it away.
			-->
			{#each allergens?.anaphylaxisWarnings ?? [] as warning, i (i)}
				<p
					class="border-t border-ec-error/20 bg-ec-error/5 px-4 py-3 text-sm font-medium text-ec-error"
				>
					🚨 {warning}
				</p>
			{/each}
			{#if fit && fit.conflicts.length > 0}
				<div class="border-t border-gray-100 px-4 py-3">
					<h3 class="text-sm font-semibold text-gray-900">Wer das so nicht essen kann</h3>
					<ul class="mt-1 space-y-0.5 text-sm text-gray-700">
						{#each fit.conflicts as c (c.pseudonym)}
							<li>
								<strong>{c.pseudonym}</strong>:
								{[
									...c.allergens.map((a) => allergenLabel(a)),
									...c.habits.map((h) => habitLabel(h))
								].join(', ')}
								{#if c.offendingIngredients.length}
									<span class="text-gray-500">— wegen {c.offendingIngredients.join(', ')}</span>
								{/if}
							</li>
						{/each}
					</ul>
				</div>
			{/if}
		</section>

		<!-- Zubereitung -->
		<section class="ec-card mt-5 p-5">
			<h2 class="font-semibold text-gray-900">📖 Zubereitung</h2>
			{#if recipe}
				<ol class="mt-3 list-decimal space-y-1 pl-5 text-sm text-gray-700">
					{#each recipe.steps as step, i (i)}<li>{step}</li>{/each}
				</ol>
			{:else}
				<p class="mt-2 text-sm text-gray-500">Ohne Gericht gibt es auch keine Schritte.</p>
			{/if}
			<label class="mt-4 block text-sm text-gray-600">
				Eigene Notizen
				<textarea
					class="mt-0.5 w-full rounded-lg border-gray-300 text-sm"
					rows="4"
					maxlength="4000"
					placeholder="Teig am Vorabend ansetzen. Zwiebeln schon am Morgen rüsten."
					value={meta.notes}
					onchange={(e) => patch({ notes: e.currentTarget.value })}></textarea>
			</label>
			<p class="mt-1 text-xs text-gray-400">
				Keine Gesundheitsangaben hier eintragen — Allergien gehören ins Lager-Profil.
			</p>
		</section>
	{/if}
</div>
