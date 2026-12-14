<script lang="ts">
	/**
	 * One meal as a row in the menu list — eCamp's activity row, for food.
	 *
	 * It is a link, not an editor. The whole row opens the meal, the way the
	 * whole row opens an activity in eCamp; everything that can be changed is
	 * changed on the meal's own page. A row with controls in it is a row that
	 * has to be read before it can be used, and a fortnight's plan is sixty of
	 * them.
	 */
	import { resolve } from '$app/paths';
	import { SLOT_LABELS } from '$lib/menu/plan';
	import {
		STATUS_LABELS,
		STATUS_STYLES,
		TAG_STYLES,
		type MealMeta,
		type MealTag
	} from '$lib/menu/meta';
	import { formatMealTime } from '$lib/menu/times';
	import { initialsOf, memberLabel } from '$lib/members';
	import type { CampMember } from '$lib/client/camps';
	import type { MealView } from './types';

	interface Props {
		meal: MealView;
		dayIndex: number;
		/** Position within the day, for the `1.2` numbering eCamp uses. */
		ordinal: number;
		meta: MealMeta;
		/** The colour to show: the meal's own tag, or the recipe's. */
		tag: MealTag;
		cooks: CampMember[];
	}

	let { meal, dayIndex, ordinal, meta, tag, cooks }: Props = $props();

	const servedAt = $derived(formatMealTime(meal.time));
	const href = $derived(resolve('/menu/[day]/[slot]', { day: String(dayIndex), slot: meal.slot }));
	const warn = $derived((meal.fit?.blocking.length ?? 0) > 0 || meal.equip.length > 0);
</script>

<a {href} class="flex items-stretch gap-3 px-4 py-2.5 hover:bg-black/[0.03]">
	<!-- The colour strip: grey, yellow or green, readable without reading. -->
	<span class="w-1 shrink-0 rounded-full {TAG_STYLES[tag].bar}" aria-hidden="true"></span>

	<span class="w-8 shrink-0 pt-0.5 text-sm text-gray-500 tabular-nums">
		{dayIndex + 1}.{ordinal}
	</span>
	<span class="shrink-0 pt-0.5"><span class="ec-cat ec-cat--ES">ES</span></span>

	<span class="min-w-0 flex-1">
		<span class="flex flex-wrap items-baseline gap-x-2">
			{#if servedAt}<span class="text-sm text-gray-600 tabular-nums">{servedAt}</span>{/if}
			<span class="font-medium text-gray-900">
				{meal.recipe?.name ?? 'Noch kein Gericht'}
			</span>
			{#if warn}<span title="Küche oder Allergien prüfen">⚠️</span>{/if}
		</span>
		<span class="block text-xs text-gray-500">
			{SLOT_LABELS[meal.slot]}
			{#if meta.persons !== null}
				· {meta.persons} Personen{/if}
			{#if meta.notes.trim()}
				· Notiz{/if}
		</span>
	</span>

	<span class="flex shrink-0 items-center gap-2">
		<span class="rounded-full px-2 py-0.5 text-xs font-medium {STATUS_STYLES[meta.status]}">
			{STATUS_LABELS[meta.status]}
		</span>
		{#each cooks as cook (cook.accountId)}
			<span class="ec-avatar ec-avatar--sm" title={memberLabel(cook)}
				>{initialsOf(memberLabel(cook))}</span
			>
		{/each}
	</span>
</a>
