<script lang="ts">
	/**
	 * The menu plan as a calendar, built to eCamp's Grobprogramm.
	 *
	 * Same shape on purpose: days across, hours down the left, and blocks that
	 * fill their column edge to edge, sized by how long the meal takes. A
	 * leader who knows eCamp should recognise this at a glance and not have to
	 * learn a second calendar — so the geometry, the numbering (`1.2`), the
	 * category marker and the avatars in the corner are all where eCamp puts
	 * them, and so is what one can *do*: drag a block to any day and any time,
	 * pull its lower edge to change how long it takes, and click an empty hour
	 * to put something there.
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
		/** The pill under the date, or `null` when the date is all there is. */
		pill?: string | null;
		meals: MealView[];
	}

	let {
		days,
		metaOf,
		tagOf,
		cooksOf,
		onpick,
		onmove = undefined,
		onresize = undefined,
		oncreate = undefined,
		currentSlot = null,
		bare = false,
		framed = true,
		locked = false
	}: {
		days: GridDay[];
		/** Ringed, when the grid sits beside the meal it belongs to. */
		currentSlot?: MealView['slot'] | null;
		/** Drops the card frame and the column head, for the day sidebar. */
		bare?: boolean;
		/** Drops the card frame but keeps the heads, for a full-page calendar. */
		framed?: boolean;
		/**
		 * Called when a block is dragged to a new day and time. The minute is
		 * where the *top* of the block lands, so a meal keeps its length.
		 * Omit to forbid dragging.
		 */
		onmove?: (
			from: { dayIndex: number; slot: MealView['slot'] },
			to: { dayIndex: number; minute: number }
		) => void;
		/** Called when a block's lower edge is pulled. Omit to forbid resizing. */
		onresize?: (at: { dayIndex: number; slot: MealView['slot'] }, minutes: number) => void;
		/** Called when an empty part of a day is clicked. Omit to forbid it. */
		oncreate?: (at: { dayIndex: number; minute: number }) => void;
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

	/**
	 * Times snap to this, so a dragged meal lands on a round minute.
	 *
	 * A quarter of an hour, as in eCamp: fine enough to say «lunch at a
	 * quarter past», coarse enough that a plan does not fill up with 10:23.
	 */
	const SNAP = 15;

	/** The shortest a meal can be pulled, in minutes. */
	const MIN_MINUTES = 15;

	/** Only meals with a dish are drawn: an empty slot is not an event. */
	const filled = $derived(days.map((day) => day.meals.filter((meal) => meal.recipe !== null)));

	/** A meal's own serving time, if the kitchen dragged it somewhere. */
	function servedOf(dayIndex: number, slot: MealView['slot']) {
		const meta = metaOf(dayIndex, slot);
		return { from: meta.servedFrom, to: meta.servedTo };
	}

	const axis = $derived(
		axisFor(
			days.flatMap((day, i) =>
				filled[i].map((meal) => resolveTime(meal.slot, meal.time, servedOf(day.index, meal.slot)))
			)
		)
	);

	const columns = $derived(
		days.map((day, i) => ({
			...day,
			placed: placeDay(
				filled[i].map((meal) => ({
					slot: meal.slot,
					time: meal.time,
					served: servedOf(day.index, meal.slot)
				})),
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

	function snap(minute: number): number {
		return Math.round(minute / SNAP) * SNAP;
	}

	/** Keeps a time inside the day, and inside the drawn grid. */
	function clampToAxis(minute: number, length: number): number {
		return Math.max(axis.fromMinute, Math.min(minute, axis.toMinute - length));
	}

	/**
	 * Dragging a meal to wherever it actually happens.
	 *
	 * The whole block is the drag source — unlike the blocks on a meal's page,
	 * a calendar block holds nothing you could want to select. What is carried
	 * is the grab point inside the block, so a meal dropped two hours down
	 * moves by two hours rather than snapping its top to the cursor.
	 */
	let drag = $state<{
		dayIndex: number;
		slot: MealView['slot'];
		/** Minutes between the top of the block and where it was grabbed. */
		grab: number;
		/** How long the dragged meal is, so the preview is its real size. */
		length: number;
	} | null>(null);

	/** Where the dragged meal would land. */
	let over = $state<{ dayIndex: number; minute: number } | null>(null);

	const draggable = $derived(Boolean(onmove) && !locked);
	const resizable = $derived(Boolean(onresize) && !locked);
	const creatable = $derived(Boolean(oncreate) && !locked);

	function dragStart(event: DragEvent, dayIndex: number, slot: MealView['slot'], duration: number) {
		if (!draggable) return;
		const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
		drag = {
			dayIndex,
			slot,
			grab: ((event.clientY - rect.top) / HOUR_HEIGHT) * 60,
			length: duration
		};
		if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
		event.dataTransfer?.setData('text/plain', `${dayIndex}:${slot}`);
	}

	/**
	 * The time of day the pointer is over, in minutes.
	 *
	 * Measured against the column rather than the event target: the blocks
	 * sit on top of the column, so an offsetY would be read from whichever
	 * block happens to be under the cursor.
	 */
	function minuteAt(element: HTMLElement, clientY: number): number {
		const rect = element.getBoundingClientRect();
		return axis.fromMinute + ((clientY - rect.top) / HOUR_HEIGHT) * 60;
	}

	/** Where the top of the dragged block would land. */
	function dropMinute(event: DragEvent): number {
		const raw = minuteAt(event.currentTarget as HTMLElement, event.clientY) - (drag?.grab ?? 0);
		return clampToAxis(snap(raw), drag?.length ?? 0);
	}

	function columnOver(event: DragEvent, dayIndex: number) {
		if (!drag || !draggable) return;
		// Without this the drop never happens: the default is "refuse".
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
		over = { dayIndex, minute: dropMinute(event) };
	}

	function columnDrop(event: DragEvent, dayIndex: number) {
		if (!drag || !onmove) {
			dragEnd();
			return;
		}
		event.preventDefault();
		onmove({ dayIndex: drag.dayIndex, slot: drag.slot }, { dayIndex, minute: dropMinute(event) });
		dragEnd();
	}

	function dragEnd() {
		drag = null;
		over = null;
	}

	/**
	 * Pulling a block's lower edge, as one does in any calendar.
	 *
	 * Pointer events rather than a second HTML drag: a drag would fight the
	 * block's own, and the pointer capture keeps the resize alive when the
	 * cursor leaves the narrow handle, which it does immediately.
	 */
	let sizing = $state<{
		dayIndex: number;
		slot: MealView['slot'];
		top: number;
		minutes: number;
	} | null>(null);

	function sizeStart(
		event: PointerEvent,
		dayIndex: number,
		slot: MealView['slot'],
		block: {
			offset: number;
			duration: number;
		}
	) {
		if (!resizable) return;
		event.preventDefault();
		event.stopPropagation();
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		sizing = {
			dayIndex,
			slot,
			top: axis.fromMinute + block.offset,
			minutes: block.duration
		};
	}

	function sizeMove(event: PointerEvent) {
		if (!sizing) return;
		const column = (event.currentTarget as HTMLElement).closest('[data-column]');
		if (!(column instanceof HTMLElement)) return;
		const end = snap(minuteAt(column, event.clientY));
		sizing = { ...sizing, minutes: Math.max(MIN_MINUTES, end - sizing.top) };
	}

	function sizeEnd(event: PointerEvent) {
		if (!sizing) return;
		const done = sizing;
		sizing = null;
		(event.currentTarget as HTMLElement).releasePointerCapture?.(event.pointerId);
		onresize?.({ dayIndex: done.dayIndex, slot: done.slot }, done.minutes);
	}

	/** Clicking an hour with nothing in it, the way eCamp opens a new activity. */
	function columnClick(event: MouseEvent, dayIndex: number) {
		if (!creatable || !oncreate) return;
		// Only the empty grid itself: a click that came from a block is the
		// block's own, and bubbles through here.
		if (event.target !== event.currentTarget) return;
		const minute = snap(minuteAt(event.currentTarget as HTMLElement, event.clientY));
		oncreate({ dayIndex, minute: clampToAxis(minute, 0) });
	}

	function alarming(meal: MealView): boolean {
		const a = meal.allergens;
		return Boolean(a && (a.anaphylaxisWarnings.length > 0 || a.affected.length > 0));
	}

	/** `"12:00"` for 720, for the label a drag shows while it is in flight. */
	function clock(minute: number): string {
		const m = Math.max(0, Math.round(minute));
		return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
	}
</script>

<div class={bare || !framed ? '' : 'ec-card overflow-hidden'}>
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
				<div class="h-[52px]"></div>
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
						<!--
							The date over the day, and under it a pill naming the day.

							eCamp puts the camp's own name for the day there -- the leader
							responsible for it. A kitchen counts its days instead, and the
							count is what every other page of this app calls them, so the
							pill says «Tag 3» and the grid stays readable when the
							programme brought no dates at all.
						-->
						<div class="ec-grid__dayhead">
							<span class="ec-grid__date">{day.label}</span>
							{#if day.pill}<span class="ec-grid__pill">{day.pill}</span>{/if}
						</div>
					{/if}

					<!--
						The whole column takes the drop, not just the blocks in it: a
						meal can be dragged to any day and any minute, including an
						hour with nothing in it. Where it lands is where it is served.
					-->
					<div
						class="relative {creatable ? 'cursor-copy' : ''}"
						style="height: {gridHeight + 12}px"
						data-column={day.index}
						role="presentation"
						ondragover={(e) => columnOver(e, day.index)}
						ondragleave={() => (over?.dayIndex === day.index ? (over = null) : null)}
						ondrop={(e) => columnDrop(e, day.index)}
						onclick={(e) => columnClick(e, day.index)}
					>
						<!-- Hour lines, so a block's time can be read off the grid. -->
						{#each axis.hours as hour (hour)}
							<div
								class="pointer-events-none absolute inset-x-0 border-t border-black/[0.06]"
								style="top: {y(hour * 60 - axis.fromMinute)}px"
							></div>
						{/each}

						<!-- Where it would land, drawn before the blocks so it sits under them. -->
						{#if over && drag && over.dayIndex === day.index}
							<div
								class="ec-block ec-block--ghost z-30"
								style="top: {y(over.minute - axis.fromMinute)}px; height: {Math.max(
									y(drag.length) - 2,
									24
								)}px"
							>
								<span class="ec-block__title tabular-nums">
									{clock(over.minute)} – {clock(over.minute + drag.length)}
								</span>
							</div>
						{/if}

						<!--
							Overlapping meals are staggered, not squeezed.

							eCamp lets a later block start a step further right and run to
							the edge of the day, lying over the one beneath it, rather than
							halving both. The first block keeps the full width, so a day
							with one clash still reads as a day and not as two thin lists,
							and every block stays wide enough to show its dish.
						-->
						{#each day.placed as block (block.slot)}
							{@const meal = day.bySlot.get(block.slot)}
							{#if meal}
								{@const meta = metaOf(day.index, block.slot)}
								{@const cooks = cooksOf(meta)}
								{@const live =
									sizing && sizing.dayIndex === day.index && sizing.slot === block.slot
										? sizing.minutes
										: block.duration}
								<div
									class="absolute"
									style="top: {y(block.offset)}px; height: {Math.max(
										y(live) - 2,
										34
									)}px; left: {(block.lane / block.lanes) * 100}%; right: 0; z-index: {block.lane +
										1}"
								>
									<button
										type="button"
										{draggable}
										ondragstart={(e) => dragStart(e, day.index, block.slot, block.duration)}
										ondragend={dragEnd}
										onclick={() => onpick(day.index, block.slot)}
										title="{SLOT_LABELS[block.slot]} · {block.label}"
										class="ec-block ec-block--fill {TAG_STYLES[tagOf(day.index, meal)]
											.block} {alarming(meal) ? 'ec-block--alarm' : ''} {block.slot === currentSlot
											? 'ec-block--current'
											: ''} {drag && drag.dayIndex === day.index && drag.slot === block.slot
											? 'opacity-40'
											: ''}"
									>
										<span class="ec-block__title">
											{day.index + 1}.{day.ordinalOf.get(block.slot)}
											{meal.recipe?.name}
										</span>
										<span class="ec-block__detail"
											>{SLOT_LABELS[block.slot]} ·
											<span class="tabular-nums">{block.label}</span></span
										>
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

									{#if resizable}
										<!--
											The lower edge, to pull the meal longer or shorter. Two
											pixels of it stick out below the block so it can be
											caught on a block that is already at its minimum.
										-->
										<span
											class="absolute inset-x-0 -bottom-0.5 h-2 cursor-ns-resize"
											role="slider"
											tabindex="-1"
											aria-label="Dauer von {SLOT_LABELS[block.slot]} ändern"
											aria-valuenow={live}
											aria-valuemin={MIN_MINUTES}
											aria-valuemax={24 * 60}
											onpointerdown={(e) => sizeStart(e, day.index, block.slot, block)}
											onpointermove={sizeMove}
											onpointerup={sizeEnd}
											onpointercancel={sizeEnd}
										></span>
									{/if}
								</div>
							{/if}
						{/each}
					</div>
				</div>
			{/each}
		</div>
	</div>
</div>
