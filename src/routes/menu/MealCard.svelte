<script lang="ts">
	import { allergenLabel } from '$lib/allergens/data';
	import { habitLabel } from '$lib/diet/habits';
	import { formatMealTime } from '$lib/menu/times';
	import { SLOT_LABELS, recipesForSlot } from '$lib/menu/plan';
	import type { DietProfile } from '$lib/menu/diet';
	import type { MealView } from './types';

	interface Props {
		meal: MealView;
		/** Head count the amounts are scaled to. */
		heads: number;
		/** Portions needing a meat-free variant; 0 when nobody eats vegetarian. */
		vegiCount: number;
		onSelect: (recipeId: string) => void;
		onDragStart: () => void;
		onDrop: () => void;
	}

	let { meal, heads, vegiCount, onSelect, onDragStart, onDrop }: Props = $props();

	const DIET_BADGE: Record<DietProfile, { label: string; cls: string }> = {
		vegan: { label: 'Vegan', cls: 'bg-green-100 text-green-800' },
		vegetarian: { label: 'Vegetarisch', cls: 'bg-green-100 text-green-800' },
		'meat-with-vegi': { label: 'Fleisch + Vegi', cls: 'bg-gray-100 text-gray-600' },
		'meat-only': { label: 'Nur Fleisch', cls: 'bg-orange-100 text-orange-800' }
	};

	function formatAmount(amount: number, unit: 'g' | 'ml' | 'stk'): string {
		if (unit === 'stk') return `${Math.round(amount)} Stk`;
		if (unit === 'g') {
			return amount >= 1000 ? `${(amount / 1000).toFixed(2)} kg` : `${Math.round(amount)} g`;
		}
		return amount >= 1000 ? `${(amount / 1000).toFixed(2)} l` : `${Math.round(amount)} ml`;
	}

	/** A meat dish still needs a separately cooked vegetarian portion. */
	const needsVegiVariant = $derived(
		vegiCount > 0 && (meal.diet?.profile === 'meat-with-vegi' || meal.diet?.profile === 'meat-only')
	);
	const conflicts = $derived(meal.fit?.conflicts ?? []);
	const servedAt = $derived(formatMealTime(meal.time));
</script>

<div class="bg-white p-3" role="group" ondragover={(e) => e.preventDefault()} ondrop={onDrop}>
	<div class="flex items-center justify-between gap-2">
		<span class="flex min-w-0 items-center gap-1.5">
			<!-- The same ES marker eCamp puts on a meal in the programme. -->
			<span class="ec-cat ec-cat--ES">ES</span>
			{#if servedAt}<span class="text-xs text-black/60 tabular-nums">{servedAt}</span>{/if}
			<span class="truncate text-xs font-semibold text-black/60 uppercase"
				>{SLOT_LABELS[meal.slot]}</span
			>
		</span>
		{#if meal.diet}
			<span
				class="rounded-full px-1.5 py-0.5 text-[10px] font-medium {DIET_BADGE[meal.diet.profile]
					.cls}">{DIET_BADGE[meal.diet.profile].label}</span
			>
		{/if}
	</div>

	<select
		class="mt-1 w-full rounded-lg border-gray-300 text-sm"
		value={meal.rid ?? ''}
		onchange={(e) => onSelect((e.target as HTMLSelectElement).value)}
	>
		<option value="">– leer –</option>
		{#each recipesForSlot(meal.slot) as recipe (recipe.id)}
			<option value={recipe.id}>{recipe.name}</option>
		{/each}
	</select>

	{#if meal.recipe && meal.scaled && meal.diet}
		<div
			class="mt-1.5 cursor-grab rounded bg-gray-50 px-2 py-1 text-xs text-gray-500"
			draggable="true"
			role="button"
			tabindex="0"
			ondragstart={onDragStart}
		>
			⠿ ziehen, um zu verschieben
		</div>

		{#if !meal.diet.ok && meal.diet.hint}
			<div class="mt-1 rounded bg-orange-50 px-2 py-1 text-[11px] text-orange-800">
				🥗 {meal.diet.hint}
			</div>
		{/if}

		{#if needsVegiVariant}
			<div class="mt-1 rounded bg-ec-success/10 px-2 py-1 text-[11px] text-ec-success">
				🥗 Vegi-Variante: {vegiCount} Portionen{meal.diet.profile === 'meat-only'
					? ' – Alternative nötig!'
					: ' separat zubereiten'}
			</div>
		{/if}

		{#each conflicts as conflict (conflict.pseudonym)}
			<div
				class="mt-1 rounded px-2 py-1 text-[11px] {conflict.allergens.length
					? 'bg-amber-50 text-amber-800'
					: 'bg-gray-100 text-gray-600'}"
			>
				<span class="font-mono font-medium">{conflict.pseudonym}</span>:
				{[...conflict.allergens.map(allergenLabel), ...conflict.habits.map(habitLabel)].join(', ')}
				{#if conflict.offendingIngredients.length}
					<span class="text-gray-500">– {conflict.offendingIngredients.join(', ')}</span>
				{/if}
			</div>
		{/each}

		{#each meal.allergens?.anaphylaxisWarnings ?? [] as warning, i (i)}
			<div class="mt-1 rounded border border-red-300 bg-red-50 p-1 text-[11px] text-red-800">
				🚑 {warning}
			</div>
		{/each}

		{#each meal.effects as effect, i (i)}
			<div class="mt-1 text-[11px] text-ec-primary" title={effect.rule}>→ {effect.reason}</div>
		{/each}

		{#each meal.equip as warning (warning.kind)}
			<div class="mt-1 rounded bg-red-50 px-2 py-1 text-[11px] font-medium text-red-800">
				🍳 {warning.message}
			</div>
		{/each}

		<details class="mt-1.5">
			<summary class="cursor-pointer text-[11px] text-gray-400 hover:text-gray-600"
				>Mengen für {heads} Pers.</summary
			>
			<ul class="mt-1 space-y-0.5 text-[11px] text-gray-600">
				{#each meal.scaled.ingredients as ingredient, i (i)}
					<li class="flex justify-between gap-2">
						<span>{ingredient.name}</span>
						<span class="font-medium">{formatAmount(ingredient.amount, ingredient.unit)}</span>
					</li>
				{/each}
			</ul>
			<div class="mt-1 text-[10px] text-gray-400">
				Kessel {meal.scaled.cooking.kesselLiter} l · Rüsten {meal.scaled.cooking
					.ruestPersonenminuten} Pers.-Min.
			</div>
		</details>
	{/if}
</div>
