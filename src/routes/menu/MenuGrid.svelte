<script lang="ts">
	/**
	 * The menu plan as a calendar, built to eCamp's Grobprogramm.
	 *
	 * Same shape on purpose: days across, hours down the left, and blocks that
	 * fill their column edge to edge, sized by how long the meal takes. A
	 * leader who knows eCamp should recognise this at a glance and not have to
	 * learn a second calendar — so the geometry, the numbering (`1.2`), the
	 * category marker and the avatars in the corner are all where eCamp puts
	 * them.
	 *
	 * What differs is the fill. eCamp colours by activity category; a kitchen
	 * has only meals, so the colour carries the thing a cook scans for instead:
	 * grey, yellow or green for normal, vegetarian and vegan.
	 *
	 * Geometry lives in lib/menu/grid.ts and is unit-tested; this file turns
	 * minutes into pixels and nothing else.
	 */
	import { axisFor, placeDay, resolveTime } from '$lib/menu/grid';
	import { SLOT_LABELS } from '$lib/menu/plan';
	import { TAG_STYLES, type MealMeta, type MealTag } from '$lib/menu/meta';
	import { initialsOf, memberLabel } from '$lib/members';
	import type { CampMember } from '$lib/client/camps';
	import { visibleMeals } from './days';
	import type { MealView } from './types';

	interface GridDay {
		index: number;
		/** The day's header, e.g. "Fr, 08. Januar 2027". */
		label: string;
		meals: MealView[];
	}

	let {
		days,
		metaOf,
		tagOf,
		cooksOf,
		onpick
	}: {
		days: GridDay[];
		metaOf: (dayIndex: number, slot: MealView['slot']) => MealMeta;
		tagOf: (dayIndex: number, meal: MealView) => MealTag;
		cooksOf: (meta: MealMeta) => CampMember[];
		/** Called when a block is clicked, so the caller can open the meal. */
		onpick: (dayIndex: number, slot: MealView['slot']) => void;
	} = $props();

	/** Pixels per hour, as in eCamp: tight enough to see a fortnight's rhythm. */
	const HOUR_HEIGHT = 44;

	/** Only meals with a dish are drawn: an empty slot is not an event. */
	const filled = $derived(days.map((day) => day.meals.filter((meal) => meal.recipe !== null)));

	const axis = $derived(axisFor(filled.flat().map((meal) => resolveTime(meal.slot, meal.time))));

	const columns = $derived(
		days.map((day, i) => ({
			...day,
			placed: placeDay(
				filled[i].map((meal) => ({ slot: meal.slot, time: meal.time })),
				axis
			),
			// Keyed by slot so a block can find its meal again without an index.
			bySlot: new Map(filled[i].map((meal) => [meal.slot, meal])),
			// The ordinal eCamp prints in front of a block, counting the day's
			// meals in the order the list shows them.
			ordinalOf: new Map(visibleMeals(day).map((m, n) => [m.slot, n + 1]))
		}))
	);

	const gridHeight = $derived(((axis.toMinute - axis.fromMinute) / 60) * HOUR_HEIGHT);

	function y(minutes: number): number {
		return (minutes / 60) * HOUR_HEIGHT;
	}

	/**
	 * Whether a block has to shout.
	 *
	 * Kapitel 7.2: an anaphylaxis warning is not dismissable, and on a view
	 * where the colour *is* the information, the warning has to beat the tag.
	 */
	function alarming(meal: MealView): boolean {
		const a = meal.allergens;
		return Boolean(a && (a.anaphylaxisWarnings.length > 0 || a.affected.length > 0));
	}
</script>

<div class="ec-card overflow-hidden">
	<div class="overflow-x-auto">
		<div class="flex min-w-max">
			<!-- The hour axis, once on the left. -->
			<div class="w-12 shrink-0 bg-white">
				<div class="h-10 border-b border-black/10"></div>
				<div class="relative" style="height: {gridHeight}px">
					{#each axis.hours as hour (hour)}
						<span
							class="absolute right-1.5 -translate-y-1/2 text-[11px] text-black/40 tabular-nums"
							style="top: {y(hour * 60 - axis.fromMinute)}px"
						>
							{String(hour).padStart(2, '0')}:00
						</span>
					{/each}
				</div>
			</div>

			{#each columns as day (day.index)}
				<div class="w-[232px] shrink-0 border-l border-black/10">
					<div
						class="ec-grid__dayhead flex h-10 items-center justify-center text-[13px] font-medium"
					>
						{day.label}
					</div>

					<div class="relative bg-white" style="height: {gridHeight}px">
						<!-- Hour lines, so a block's time can be read off the grid. -->
						{#each axis.hours as hour (hour)}
							<div
								class="absolute inset-x-0 border-t border-black/[0.07]"
								style="top: {y(hour * 60 - axis.fromMinute)}px"
							></div>
						{/each}

						{#each day.placed as block (block.slot)}
							{@const meal = day.bySlot.get(block.slot)}
							{#if meal}
								{@const meta = metaOf(day.index, block.slot)}
								{@const cooks = cooksOf(meta)}
								<button
									type="button"
									onclick={() => onpick(day.index, block.slot)}
									title="{SLOT_LABELS[block.slot]} · {block.label}"
									class="ec-block {TAG_STYLES[tagOf(day.index, meal)].block} {alarming(meal)
										? 'ec-block--alarm'
										: ''}"
									style="top: {y(block.offset)}px; height: {Math.max(y(block.duration) - 2, 24)}px"
								>
									<span class="block truncate text-[12px] leading-tight font-semibold">
										<span class="tabular-nums">{day.index + 1}.{day.ordinalOf.get(block.slot)}</span
										>
										ES: {meal.recipe?.name}
									</span>
									{#if cooks.length}
										<span class="absolute right-1 bottom-1 flex gap-0.5">
											{#each cooks as cook (cook.accountId)}
												<span class="ec-avatar ec-avatar--xs" title={memberLabel(cook)}
													>{initialsOf(memberLabel(cook))}</span
												>
											{/each}
										</span>
									{/if}
								</button>
							{/if}
						{/each}
					</div>
				</div>
			{/each}
		</div>
	</div>
</div>
