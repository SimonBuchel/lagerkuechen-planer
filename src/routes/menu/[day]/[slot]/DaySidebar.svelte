<script lang="ts">
	/**
	 * The day this meal belongs to, as a calendar column beside it.
	 *
	 * eCamp puts a «Tagesübersicht» next to an open activity, and it is the
	 * thing that makes the page feel like part of a day rather than a form in
	 * a vacuum: you see what comes before and after, and you move to it with
	 * one click instead of going back to the plan and in again.
	 *
	 * It is the same grid the calendar page draws — same geometry, same
	 * colours, same blocks — fed a single day. Two calendars that render the
	 * same thing differently is a bug waiting to be filed.
	 */
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import { readJson, writeJson } from '$lib/storage/local';
	import { effectiveTag, readMeta, type MealMeta } from '$lib/menu/meta';
	import { session } from '$lib/stores/session.svelte';
	import MenuGrid from '../../MenuGrid.svelte';
	import type { CampMember } from '$lib/client/camps';
	import type { DayView } from '../../days';
	import type { MealSlot } from '$lib/rules/types';
	import type { MealView } from '../../types';

	let { day, current }: { day: DayView | undefined; current: MealSlot } = $props();

	const OPEN_KEY = 'day-sidebar';

	/**
	 * Open by default, and remembered. A kitchen working through one long
	 * menu wants the width; one jumping between the day's three meals wants
	 * the column. Neither should have to say so twice.
	 */
	let open = $state(true);
	$effect(() => {
		const stored = readJson<boolean>(OPEN_KEY, (v): v is boolean => typeof v === 'boolean');
		if (stored !== null) open = stored;
	});

	function toggle() {
		open = !open;
		writeJson(OPEN_KEY, open);
	}

	const DAY_FORMAT = new Intl.DateTimeFormat('de-CH', {
		weekday: 'short',
		day: '2-digit',
		month: 'long'
	});

	const label = $derived.by(() => {
		if (!day) return '';
		if (!day.date) return `Tag ${day.index + 1}`;
		const parsed = new Date(`${day.date}T12:00:00`);
		return Number.isNaN(parsed.getTime()) ? day.date : DAY_FORMAT.format(parsed);
	});

	function metaOf(dayIndex: number, slot: MealSlot): MealMeta {
		return readMeta(session.plan, dayIndex, slot);
	}

	function tagOf(dayIndex: number, meal: MealView) {
		return effectiveTag(readMeta(session.plan, dayIndex, meal.slot), meal.diet?.profile ?? null);
	}

	function cooksOf(meta: MealMeta): CampMember[] {
		return session.members.filter((m) => meta.cooks.includes(m.accountId));
	}

	function open_(dayIndex: number, slot: MealSlot) {
		void goto(resolve('/menu/[day]/[slot]', { day: String(dayIndex), slot }));
	}
</script>

{#if day}
	<aside class="hidden shrink-0 lg:block {open ? 'w-[300px]' : 'w-10'}">
		<div class="ec-card overflow-hidden">
			<header class="flex items-center gap-2 border-b border-gray-100 px-3 py-2">
				{#if open}
					<h2 class="min-w-0 flex-1 truncate text-sm font-semibold text-gray-900">
						Tagesübersicht
					</h2>
				{/if}
				<button
					type="button"
					class="rounded px-1.5 py-0.5 text-gray-500 hover:bg-gray-100"
					aria-expanded={open}
					aria-label={open ? 'Tagesübersicht einklappen' : 'Tagesübersicht ausklappen'}
					onclick={toggle}
				>
					{open ? '‹' : '›'}
				</button>
			</header>

			{#if open}
				<div class="px-3 py-2 text-sm text-gray-600">{label}</div>
				<MenuGrid
					days={[{ index: day.index, label: '', meals: day.meals }]}
					{metaOf}
					{tagOf}
					{cooksOf}
					currentSlot={current}
					bare
					onpick={open_}
				/>
			{/if}
		</div>
	</aside>
{/if}
