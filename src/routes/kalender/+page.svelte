<script lang="ts">
	/**
	 * The menu plan as a calendar — eCamp's Grobprogramm, for food.
	 *
	 * Its own page rather than a tab inside the list, because that is where a
	 * leader who knows eCamp looks for it: the camp's own tab opens the list
	 * of meals, and «Menüplan» opens the calendar of them.
	 *
	 * It answers the questions the list cannot: three heavy evenings in a row,
	 * a five-hour hole between a late lunch and a late dinner, a hiking day
	 * with nothing portable at midday. Those are shapes, and a shape is seen
	 * rather than read. Clicking a block opens the meal, exactly as clicking a
	 * block in eCamp opens the activity.
	 */
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { ensurePlan, session } from '$lib/stores/session.svelte';
	import { ruleHitsFor } from '$lib/menu/autoplan';
	import { effectiveTag, readMeta, type MealMeta } from '$lib/menu/meta';
	import { buildDayViews } from '../menu/days';
	import MenuGrid from '../menu/MenuGrid.svelte';
	import type { CampMember } from '$lib/client/camps';
	import type { MealSlot } from '$lib/rules/types';
	import type { MealView } from '../menu/types';

	const ctx = session.context;
	const program = $derived(session.program);
	const plan = $derived(session.plan);

	$effect(() => {
		if (program) ensurePlan();
	});

	const ruleHits = $derived(program ? ruleHitsFor(program) : []);
	const days = $derived(buildDayViews(program, plan, ctx, ruleHits));

	/** Weekday and date, the way eCamp heads a column: «Fr, 08. Januar 2027». */
	const DAY_FORMAT = new Intl.DateTimeFormat('de-CH', {
		weekday: 'short',
		day: '2-digit',
		month: 'long',
		year: 'numeric'
	});

	function columnLabel(date: string | null, index: number): string {
		if (!date) return `Tag ${index + 1}`;
		const parsed = new Date(`${date}T12:00:00`);
		return Number.isNaN(parsed.getTime()) ? date : DAY_FORMAT.format(parsed);
	}

	function metaOf(dayIndex: number, slot: MealSlot): MealMeta {
		return readMeta(plan, dayIndex, slot);
	}

	function tagOf(dayIndex: number, meal: MealView) {
		return effectiveTag(readMeta(plan, dayIndex, meal.slot), meal.diet?.profile ?? null);
	}

	function cooksOf(meta: MealMeta): CampMember[] {
		return session.members.filter((m) => meta.cooks.includes(m.accountId));
	}

	function openMeal(day: number, slot: MealSlot) {
		void goto(resolve('/menu/[day]/[slot]', { day: String(day), slot }));
	}
</script>

<svelte:head><title>Menüplan – Lagerküchen-Planer</title></svelte:head>

<div class="mx-auto max-w-[1400px] px-4 py-6">
	{#if !program}
		<div class="ec-card p-6">
			<h1 class="font-semibold text-gray-900">Noch kein Programm</h1>
			<p class="mt-1 text-sm text-gray-600">
				Importiere zuerst das Lagerprogramm — der Kalender zeigt die Menüs dort, wo wirklich
				gegessen wird.
			</p>
			<a class="ec-btn ec-btn--primary mt-4 inline-block" href={resolve('/import')}
				>Programm importieren</a
			>
		</div>
	{:else}
		<!--
			The title bar of eCamp's Grobprogramm: the view on the left, the
			camp in the middle, and room on the right for what acts on it.
		-->
		<div class="ec-card mb-4 flex items-center gap-3 px-4 py-2.5">
			<h1 class="text-lg font-semibold text-gray-900">Menüplan</h1>
			<span class="flex-1 truncate text-center text-sm text-gray-600">
				{session.campName ?? 'Lager'}
			</span>
			<a href={resolve('/menu')} class="ec-btn ec-btn--outlined">☰ Liste</a>
		</div>

		<MenuGrid
			days={days.map((day) => ({
				index: day.index,
				label: columnLabel(day.date, day.index),
				meals: day.meals
			}))}
			{metaOf}
			{tagOf}
			{cooksOf}
			onpick={openMeal}
		/>

		<p class="mt-2 text-xs text-white/60">
			Ein Block zeigt, wann gegessen wird. Grau, gelb und grün stehen für normal, vegetarisch und
			vegan; ein roter Rand heisst, dass jemand im Lager das so nicht essen kann. Klick auf einen
			Block öffnet das Menü.
		</p>
	{/if}
</div>
