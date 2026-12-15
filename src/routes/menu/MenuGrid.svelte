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
		onpick,
		onmove = undefined,
		currentSlot = null,
		bare = false,
		locked = false
	}: {
		days: GridDay[];
		/** Ringed, when the grid sits beside the meal it belongs to. */
		currentSlot?: MealView['slot'] | null;
		/** Drops the card frame and the column head, for the day sidebar. */
		bare?: boolean;
		/** Called when a block is dragged onto another one. Omit to forbid it. */
		onmove?: (
			from: { dayIndex: number; slot: MealView['slot'] },
			to: { dayIndex: number; slot: MealView['slot'] }
		) => void;
		/** Fixes the layout: blocks still open, but no longer move. */
		locked?: boolean;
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
	/**
	 * Dragging a meal onto another, as eCamp drags an activity.
	 *
	 * The whole block is the drag source here — unlike the blocks on a meal's
	 * page, a calendar block holds nothing you could want to select, and a
	 * handle inside a 24-pixel block would be most of the block.
	 */
	let drag = $state<{ dayIndex: number; slot: MealView['slot'] } | null>(null);
	let over = $state<string | null>(null);

	const draggable = $derived(Boolean(onmove) && !locked);

	function key(dayIndex: number, slot: MealView['slot']): string {
		return `${dayIndex}:${slot}`;
	}

	function dragStart(event: DragEvent, dayIndex: number, slot: MealView['slot']) {
		if (!draggable) return;
		drag = { dayIndex, slot };
		if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
		event.dataTransfer?.setData('text/plain', key(dayIndex, slot));
	}

	function dragOver(event: DragEvent, dayIndex: number, slot: MealView['slot']) {
		if (!drag || !draggable) return;
		if (drag.dayIndex === dayIndex && drag.slot === slot) return;
		// Without this the drop never happens: the default is "refuse".
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
		over = key(dayIndex, slot);
	}

	function drop(event: DragEvent, dayIndex: number, slot: MealView['slot']) {
		event.preventDefault();
		if (drag && onmove && (drag.dayIndex !== dayIndex || drag.slot !== slot)) {
			onmove(drag, { dayIndex, slot });
		}
		dragEnd();
	}

	function dragEnd() {
		drag = null;
		over = null;
	}

	function alarming(meal: MealView): boolean {
		const a = meal.allergens;
		return Boolean(a && (a.anaphylaxisWarnings.length > 0 || a.affected.length > 0));
	}
</script>

<div class={bare ? '' : 'ec-card overflow-hidden'}>
	<!--
		One scroller, so the hour gutter and the days stay in step.

		The columns share the width rather than each taking a fixed slice: a
		three-day camp fills the page instead of leaving two thirds of it
		empty, and a fortnight keeps every column wide enough to read and
		scrolls sideways.
	-->
	<div class="overflow-x-auto">
		<div class="flex" style="min-width: {bare ? 0 : Math.min(days.length, 7) * 160 + 56}px">
			<!-- The hour axis, once on the left. -->
			<div class="w-14 shrink-0">
				<div class="h-11"></div>
				<div class="relative" style="height: {gridHeight}px">
					{#each axis.hours as hour (hour)}
						<span
							class="absolute right-2 -translate-y-1/2 text-[11px] font-medium text-black/35 tabular-nums"
							style="top: {y(hour * 60 - axis.fromMinute)}px"
						>
							{String(hour).padStart(2, '0')}:00
						</span>
					{/each}
				</div>
			</div>

			{#each columns as day (day.index)}
				<div class="flex-1 basis-0 border-l border-black/[0.06]">
					{#if !bare}
						<div class="ec-grid__dayhead flex h-11 items-center justify-center">
							{day.label}
						</div>
					{/if}

					<div class="relative" style="height: {gridHeight + 12}px">
						<!-- Hour lines, so a block's time can be read off the grid. -->
						{#each axis.hours as hour (hour)}
							<div
								class="absolute inset-x-0 border-t border-black/[0.06]"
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
									{draggable}
									ondragstart={(e) => dragStart(e, day.index, block.slot)}
									ondragover={(e) => dragOver(e, day.index, block.slot)}
									ondragleave={() => (over === key(day.index, block.slot) ? (over = null) : null)}
									ondrop={(e) => drop(e, day.index, block.slot)}
									ondragend={dragEnd}
									onclick={() => onpick(day.index, block.slot)}
									title="{SLOT_LABELS[block.slot]} · {block.label}"
									class="ec-block {TAG_STYLES[tagOf(day.index, meal)].block} {alarming(meal)
										? 'ec-block--alarm'
										: ''} {block.slot === currentSlot ? 'ec-block--current' : ''} {drag &&
									drag.dayIndex === day.index &&
									drag.slot === block.slot
										? 'opacity-40'
										: ''} {over === key(day.index, block.slot) ? 'ec-block--over' : ''}"
									style="top: {y(block.offset)}px; height: {Math.max(y(block.duration) - 3, 24)}px"
								>
									<span class="block truncate text-[12.5px] leading-snug font-medium">
										<span class="tabular-nums opacity-55"
											>{day.index + 1}.{day.ordinalOf.get(block.slot)}</span
										>
										{meal.recipe?.name}
									</span>
									{#if cooks.length}
										<span class="absolute right-1.5 bottom-1.5 flex gap-0.5">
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
