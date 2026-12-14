<script lang="ts">
	/**
	 * The menu plan as a calendar, laid out like eCamp's Grobprogramm: days
	 * across, hours down, meals as blocks where they are actually served.
	 *
	 * The list view answers "what is on Tuesday". This one answers the
	 * questions a kitchen has — three heavy evenings in a row, a gap between
	 * a late lunch and a late dinner, a hiking day with nothing portable at
	 * midday. Those are shapes, and a shape is seen rather than read.
	 *
	 * Geometry lives in lib/menu/grid.ts and is unit-tested; this file turns
	 * minutes into pixels and nothing else.
	 */
	import { axisFor, placeDay, resolveTime } from '$lib/menu/grid';
	import { SLOT_LABELS } from '$lib/menu/plan';
	import type { MealView } from './types';

	interface GridDay {
		index: number;
		/** The day's header, e.g. "Fr, 08.01.2027". */
		label: string;
		meals: MealView[];
	}

	let {
		days,
		onpick
	}: {
		days: GridDay[];
		/** Called when a block is clicked, so the caller can open its editor. */
		onpick: (dayIndex: number, slot: MealView['slot']) => void;
	} = $props();

	/** Pixels per hour. Enough that a 30-minute block still fits two lines. */
	const HOUR_HEIGHT = 56;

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
			bySlot: new Map(filled[i].map((meal) => [meal.slot, meal]))
		}))
	);

	const gridHeight = $derived(((axis.toMinute - axis.fromMinute) / 60) * HOUR_HEIGHT);

	function y(minutes: number): number {
		return (minutes / 60) * HOUR_HEIGHT;
	}

	/**
	 * Red when somebody cannot eat the meal, amber when a rule nudged it.
	 *
	 * Anaphylaxis outranks everything: Kapitel 7.2 says those warnings must
	 * not be dismissable, and on this view the colour is the warning.
	 */
	function tone(meal: MealView): string {
		const allergens = meal.allergens;
		if (allergens && (allergens.anaphylaxisWarnings.length || allergens.affected.length)) {
			return 'border-l-ec-error bg-ec-error/5';
		}
		if (meal.effects.length) return 'border-l-ec-warning bg-ec-warning/5';
		return 'border-l-ec-primary bg-white';
	}
</script>

<div class="ec-card overflow-x-auto">
	<div class="flex min-w-max">
		<!-- The hour axis, once on the left. -->
		<div class="w-14 shrink-0 border-r border-black/10">
			<div class="h-12 border-b border-black/10"></div>
			<div class="relative" style="height: {gridHeight}px">
				{#each axis.hours as hour (hour)}
					<span
						class="absolute right-1 -translate-y-1/2 text-[11px] text-black/38 tabular-nums"
						style="top: {y(hour * 60 - axis.fromMinute)}px"
					>
						{String(hour).padStart(2, '0')}:00
					</span>
				{/each}
			</div>
		</div>

		{#each columns as day (day.index)}
			<div class="w-56 shrink-0 border-r border-black/10 last:border-r-0">
				<div
					class="ec-grid__dayhead flex h-12 items-center justify-center border-b border-black/10 text-sm font-medium"
				>
					{day.label}
				</div>

				<div class="relative" style="height: {gridHeight}px">
					<!-- Hour lines, so a block's time can be read off the grid. -->
					{#each axis.hours as hour (hour)}
						<div
							class="absolute inset-x-0 border-t border-black/5"
							style="top: {y(hour * 60 - axis.fromMinute)}px"
						></div>
					{/each}

					{#each day.placed as block (block.slot)}
						{@const meal = day.bySlot.get(block.slot)}
						{#if meal}
							<button
								type="button"
								onclick={() => onpick(day.index, block.slot)}
								title="{SLOT_LABELS[block.slot]} · {block.label} – zum Ändern klicken"
								class="absolute inset-x-1 overflow-hidden rounded-sm border-l-4 px-2 py-1 text-left
									shadow-sm transition hover:brightness-95 {tone(meal)}"
								style="top: {y(block.offset)}px; height: {Math.max(y(block.duration) - 2, 26)}px"
							>
								<span class="block truncate text-[11px] text-black/60 tabular-nums">
									ES {block.label}
								</span>
								<span class="block truncate text-[13px] font-medium">
									{meal.recipe?.name}
								</span>
							</button>
						{/if}
					{/each}
				</div>
			</div>
		{/each}
	</div>
</div>
