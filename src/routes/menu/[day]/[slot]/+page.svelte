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
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { ensurePlan, session } from '$lib/stores/session.svelte';
	import { MENU_SLOTS, SLOT_LABELS, recipeById, recipesForSlot } from '$lib/menu/plan';
	import {
		MEAL_STATUSES,
		MEAL_TAGS,
		STATUS_LABELS,
		STATUS_STYLES,
		TAG_LABELS,
		TAG_STYLES,
		readMeta,
		writeMeta,
		type MealStatus,
		type MealTag
	} from '$lib/menu/meta';
	import { groupsForMeal } from '$lib/menu/portions';
	import { formatMealTime, mealTimeFor } from '$lib/menu/times';
	import { mealDietStatus, vegiShare } from '$lib/menu/diet';
	import { recipeFit } from '$lib/menu/fit';
	import { scaleRecipe } from '$lib/recipes/scale';
	import { evaluateMeal } from '$lib/allergens/evaluate';
	import { allergenLabel } from '$lib/allergens/data';
	import { habitLabel } from '$lib/diet/habits';
	import { checkEquipment } from '$lib/quantities/kessel';
	import { totalHeadcount } from '$lib/quantities/scale';
	import { initialsOf } from '$lib/stores/team';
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

	/**
	 * The colour shown. An explicit tag wins; otherwise the recipe answers,
	 * so a vegan dish is green without anybody having to say so.
	 */
	const tag = $derived.by((): MealTag => {
		if (meta.tag) return meta.tag;
		if (diet?.profile === 'vegan') return 'vegan';
		if (diet?.profile === 'vegetarian') return 'vegi';
		return 'normal';
	});

	/** Preparation time for the whole batch, the number a cook plans backwards from. */
	const prepMinutes = $derived(
		recipe
			? Math.round(recipe.cooking.ruestBasisMin + recipe.cooking.ruestProPortionMin * persons)
			: 0
	);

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

	function back() {
		void goto(resolve('/menu'));
	}
</script>

<svelte:head><title>{recipe?.name ?? 'Menü'} – Lagerküchen-Planer</title></svelte:head>

<div class="mx-auto max-w-5xl px-4 py-8">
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
			Header bar, in eCamp's shape: back arrow, number, category badge and
			the title, with the dish picker where eCamp puts "Bearbeiten".
		-->
		<div class="ec-card">
			<div class="flex flex-wrap items-center gap-3 border-b border-gray-100 px-4 py-3">
				<button
					class="rounded-full px-2 py-1 text-lg text-gray-500 hover:bg-gray-100"
					aria-label="Zurück zum Menüplan"
					onclick={back}>←</button
				>
				<span class="text-sm font-semibold text-gray-500 tabular-nums">
					{dayIndex + 1}.{MENU_SLOTS.indexOf(slot) + 1}
				</span>
				<span class="ec-cat ec-cat--ES">ES</span>
				<h1 class="min-w-0 flex-1 truncate text-lg font-semibold text-gray-900">
					{recipe?.name ?? SLOT_LABELS[slot]}
				</h1>
				<span class="rounded-full px-2 py-0.5 text-xs font-medium {TAG_STYLES[tag].chip}">
					{TAG_LABELS[tag]}
				</span>
			</div>

			<div class="grid gap-4 px-4 py-4 sm:grid-cols-2 lg:grid-cols-4">
				<div class="text-sm">
					<div class="text-xs text-gray-500">Mahlzeit</div>
					<div class="font-medium text-gray-900">
						{SLOT_LABELS[slot]} · Tag {dayIndex + 1}
					</div>
					<div class="text-xs text-gray-500">{dayDate ?? 'ohne Datum'}</div>
				</div>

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
						{#each MEAL_STATUSES as s (s)}<option value={s}>{STATUS_LABELS[s]}</option>{/each}
					</select>
				</label>

				<fieldset class="text-sm text-gray-600">
					<legend class="text-sm">Farbe</legend>
					<div class="mt-1 flex gap-1.5">
						{#each MEAL_TAGS as t (t)}
							<button
								type="button"
								class="flex items-center gap-1.5 rounded-full border px-2 py-1 text-xs {meta.tag ===
								t
									? 'border-gray-400 bg-gray-50 font-medium text-gray-900'
									: 'border-gray-200 text-gray-500 hover:bg-gray-50'}"
								aria-pressed={meta.tag === t}
								onclick={() => patch({ tag: meta.tag === t ? null : t })}
							>
								<span class="h-2.5 w-2.5 rounded-full {TAG_STYLES[t].swatch}"></span>
								{TAG_LABELS[t]}
							</button>
						{/each}
					</div>
					{#if meta.tag === null}
						<p class="mt-1 text-xs text-gray-400">Automatisch aus dem Rezept: {TAG_LABELS[tag]}</p>
					{/if}
				</fieldset>
			</div>
		</div>

		<div class="mt-5 grid gap-5 lg:grid-cols-2">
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

			<!-- Verantwortlich -->
			<section class="ec-card p-5">
				<h2 class="font-semibold text-gray-900">🧑‍🍳 Verantwortlich</h2>
				<p class="mt-0.5 text-xs text-gray-500">
					Wer dieses Menü kocht. Das Küchenteam pflegst du unter «Lager».
				</p>
				{#if ctx.kitchenTeam.length === 0}
					<p class="mt-3 text-sm text-gray-500">
						Noch niemand im Küchenteam.
						<a class="text-ec-primary hover:underline" href={resolve('/lager')}>Jetzt erfassen</a>
					</p>
				{:else}
					<ul class="mt-3 flex flex-wrap gap-2">
						{#each ctx.kitchenTeam as member (member.id)}
							{@const on = meta.cooks.includes(member.id)}
							<li>
								<button
									type="button"
									class="flex items-center gap-1.5 rounded-full border py-1 pr-2.5 pl-1 text-sm {on
										? 'border-ec-primary bg-ec-primary/10 text-gray-900'
										: 'border-gray-200 text-gray-600 hover:bg-gray-50'}"
									aria-pressed={on}
									onclick={() => toggleCook(member.id)}
								>
									<span class="ec-avatar ec-avatar--sm">{initialsOf(member.label)}</span>
									{member.label}
								</button>
							</li>
						{/each}
					</ul>
				{/if}

				<div class="mt-4 border-t border-gray-100 pt-3">
					<span class="rounded-full px-2 py-0.5 text-xs font-medium {STATUS_STYLES[meta.status]}">
						{STATUS_LABELS[meta.status]}
					</span>
					<span class="ml-2 text-xs text-gray-500">
						{#if meta.status === 'eingekauft'}
							Alles für dieses Menü ist gekauft.
						{:else if meta.status === 'nicht-geplant'}
							Zählt weiter zum Einkauf, ist aber noch nicht entschieden.
						{:else}
							Standard: geplant, aber noch nicht eingekauft.
						{/if}
					</span>
				</div>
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
