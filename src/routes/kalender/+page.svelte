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
	import { moveMeal } from '$lib/menu/plan';
	import { defaultLength, resolveTime } from '$lib/menu/grid';
	import { clockOf, slotForDrop, SLOTS_IN_ORDER } from '$lib/menu/calendar';
	import { aiPlanInput, applyAiAssignment, emptyPlan, proposePlan } from '$lib/menu/plan-actions';
	import type { AiAssignment } from '$lib/menu/ai';
	import { page } from '$app/state';
	import {
		MEAL_TAGS,
		TAG_LABELS,
		TAG_STYLES,
		effectiveTag,
		readMeta,
		writeMeta,
		type MealMeta
	} from '$lib/menu/meta';
	import { readJson, writeJson } from '$lib/storage/local';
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

	let menuOpen = $state(false);

	const aiConfigured = $derived(page.data.aiConfigured === true);
	let aiLoading = $state(false);
	let aiError = $state<string | null>(null);

	/** Ask the model for a plan; whatever it leaves empty the planner fills. */
	async function smartPlan() {
		if (!program) return;
		aiLoading = true;
		aiError = null;
		try {
			const res = await fetch('/api/ai-plan', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(aiPlanInput(program, ctx))
			});
			const data = await res.json();
			if (!res.ok) {
				aiError = data.error ?? 'KI-Planung fehlgeschlagen.';
				return;
			}
			session.plan = applyAiAssignment(program, ctx, data.assignment as AiAssignment);
		} catch {
			aiError = 'Netzwerkfehler – bitte erneut versuchen.';
		} finally {
			aiLoading = false;
		}
	}

	/**
	 * A fixed layout, as eCamp can fix its programme.
	 *
	 * A plan that is settled should not move because somebody brushed a
	 * block with the mouse while reading it. Remembered per browser: it is
	 * about how this person is working, not about the camp.
	 */
	const LOCK_KEY = 'menu-grid-locked';
	let locked = $state(false);
	$effect(() => {
		const stored = readJson<boolean>(LOCK_KEY, (v): v is boolean => typeof v === 'boolean');
		if (stored !== null) locked = stored;
	});

	function metaOf(dayIndex: number, slot: MealSlot): MealMeta {
		return readMeta(plan, dayIndex, slot);
	}

	function tagOf(dayIndex: number, meal: MealView) {
		return effectiveTag(readMeta(plan, dayIndex, meal.slot), meal.diet?.profile ?? null);
	}

	function cooksOf(meta: MealMeta): CampMember[] {
		return session.members.filter((m) => meta.cooks.includes(m.accountId));
	}

	/** The meals a day already has a dish for. */
	function takenOn(dayIndex: number): Set<MealSlot> {
		const day = days[dayIndex];
		return new Set((day?.meals ?? []).filter((m) => m.recipe !== null).map((m) => m.slot));
	}

	/** How long a meal currently lasts, in minutes. */
	function lengthOf(dayIndex: number, slot: MealSlot): number {
		const meal = days[dayIndex]?.meals.find((m) => m.slot === slot) ?? null;
		const meta = metaOf(dayIndex, slot);
		const t = resolveTime(slot, meal?.time ?? null, {
			from: meta.servedFrom,
			to: meta.servedTo
		});
		return t.to - t.from;
	}

	/**
	 * A meal dragged to a day and a time.
	 *
	 * Two things happen, and they are separate on purpose: the dish moves to
	 * a slot on the target day — which is what the rest of the app reads, so
	 * amounts, shopping and dossier follow — and the meal is given the time
	 * it was actually dropped at. The slot keeps the meal's kind where it
	 * can; see `slotForDrop`.
	 */
	function moveTo(
		from: { dayIndex: number; slot: MealSlot },
		to: { dayIndex: number; minute: number }
	) {
		if (!session.plan || !session.plan.days[to.dayIndex]) return;
		const length = lengthOf(from.dayIndex, from.slot);
		const taken = takenOn(to.dayIndex);
		// Its own slot is not «taken» by itself when it stays on the same day.
		if (from.dayIndex === to.dayIndex) taken.delete(from.slot);
		const slot = slotForDrop(taken, to.minute, from.slot);

		moveMeal(session.plan, from, { dayIndex: to.dayIndex, slot });
		writeMeta(session.plan, to.dayIndex, slot, {
			servedFrom: clockOf(to.minute),
			servedTo: clockOf(to.minute + length)
		});
	}

	/** The lower edge pulled: same start, new end. */
	function resizeTo(at: { dayIndex: number; slot: MealSlot }, minutes: number) {
		if (!session.plan) return;
		const meal = days[at.dayIndex]?.meals.find((m) => m.slot === at.slot) ?? null;
		const meta = metaOf(at.dayIndex, at.slot);
		const start = resolveTime(at.slot, meal?.time ?? null, {
			from: meta.servedFrom,
			to: meta.servedTo
		}).from;
		writeMeta(session.plan, at.dayIndex, at.slot, {
			servedFrom: clockOf(start),
			servedTo: clockOf(start + minutes)
		});
	}

	/**
	 * An empty hour clicked, as eCamp opens a new activity there.
	 *
	 * The meal is given the time first, then its page opens so a dish can be
	 * picked — an empty slot is not drawn, so without the second half the
	 * click would look like nothing happened.
	 */
	function createAt(at: { dayIndex: number; minute: number }) {
		if (!session.plan || !session.plan.days[at.dayIndex]) return;
		const taken = takenOn(at.dayIndex);
		if (taken.size >= SLOTS_IN_ORDER.length) return;
		const slot = slotForDrop(taken, at.minute, null);
		writeMeta(session.plan, at.dayIndex, slot, {
			servedFrom: clockOf(at.minute),
			servedTo: clockOf(at.minute + defaultLength(slot))
		});
		openMeal(at.dayIndex, slot);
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
		<div class="ec-card ec-card--overflow relative mb-4 flex items-center gap-3 px-4 py-2.5">
			<h1 class="text-lg font-semibold text-gray-900">Menüplan</h1>
			<span class="flex-1 truncate text-center text-sm text-gray-600">
				{session.campName ?? 'Lager'}
			</span>
			<!--
				The view's own menu, where eCamp keeps one: what acts on the
				whole plan rather than on a single meal.
			-->
			<button
				type="button"
				class="rounded-full px-2 py-1 text-lg leading-none text-gray-500 hover:bg-gray-100"
				aria-label="Menü"
				aria-expanded={menuOpen}
				onclick={() => (menuOpen = !menuOpen)}>⋮</button
			>
			{#if menuOpen}
				<!-- A click anywhere else closes it, which is what a menu does. -->
				<button
					type="button"
					class="fixed inset-0 z-10 cursor-default"
					aria-label="Menü schliessen"
					onclick={() => (menuOpen = false)}
				></button>
				<div
					class="ec-card absolute top-full right-2 z-20 mt-1 w-64 overflow-hidden py-1 shadow-lg"
					role="menu"
				>
					<a
						href={resolve('/menu')}
						class="block px-4 py-2 text-sm hover:bg-gray-50"
						role="menuitem">☰ Als Liste zeigen</a
					>
					<button
						type="button"
						class="block w-full px-4 py-2 text-left text-sm hover:bg-gray-50"
						role="menuitem"
						onclick={() => {
							locked = !locked;
							writeJson(LOCK_KEY, locked);
							menuOpen = false;
						}}
					>
						{locked ? '🔓 Layout entsperren' : '🔒 Layout fixieren'}
						<span class="block text-xs text-gray-400">
							{locked
								? 'Blöcke lassen sich wieder verschieben.'
								: 'Schützt vor Verschieben aus Versehen.'}
						</span>
					</button>
					<a
						href={resolve('/dossier')}
						class="block px-4 py-2 text-sm hover:bg-gray-50"
						role="menuitem"
					>
						📄 Als PDF drucken
						<span class="block text-xs text-gray-400"
							>Über das Dossier, mit Rezepten und Mengen.</span
						>
					</a>

					<div class="my-1 border-t border-gray-100"></div>

					{#if aiConfigured}
						<button
							type="button"
							class="block w-full px-4 py-2 text-left text-sm hover:bg-gray-50 disabled:opacity-50"
							role="menuitem"
							disabled={aiLoading || !program}
							onclick={() => {
								menuOpen = false;
								void smartPlan();
							}}
						>
							{aiLoading ? '… plant' : '✨ Smart-Plan'}
							<span class="block text-xs text-gray-400"
								>Lässt die KI den ganzen Plan vorschlagen.</span
							>
						</button>
					{/if}

					<button
						type="button"
						class="block w-full px-4 py-2 text-left text-sm hover:bg-gray-50 disabled:opacity-50"
						role="menuitem"
						disabled={!program}
						onclick={() => {
							menuOpen = false;
							if (program) session.plan = proposePlan(program, ctx);
						}}
					>
						🔄 Neu vorschlagen
						<span class="block text-xs text-gray-400">Plant alle Tage neu, ohne KI.</span>
					</button>

					<a
						href={resolve('/admin')}
						class="block px-4 py-2 text-sm hover:bg-gray-50"
						role="menuitem"
					>
						⚙️ Lager, Allergien, Team
						<span class="block text-xs text-gray-400">Woraus der Plan gerechnet wird.</span>
					</a>

					<button
						type="button"
						class="block w-full px-4 py-2 text-left text-sm text-ec-error hover:bg-gray-50 disabled:opacity-50"
						role="menuitem"
						disabled={!program}
						onclick={() => {
							menuOpen = false;
							if (program) session.plan = emptyPlan(program);
						}}
					>
						🗑️ Menüplan leeren
						<span class="block text-xs text-gray-400">Alle Tage bleiben, alle Menüs gehen.</span>
					</button>
				</div>
			{/if}
		</div>

		{#if aiError}
			<div class="ec-card mt-3 px-4 py-2.5 text-sm text-ec-error" role="status">{aiError}</div>
		{/if}

		<MenuGrid
			days={days.map((day) => ({
				index: day.index,
				label: columnLabel(day.date, day.index),
				meals: day.meals
			}))}
			{metaOf}
			{tagOf}
			{cooksOf}
			{locked}
			onpick={openMeal}
			onmove={moveTo}
			onresize={resizeTo}
			oncreate={createAt}
		/>

		<!-- A legend reads as a legend: the marks themselves, not a sentence
		     describing them. -->
		<div class="ec-card mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 text-xs">
			{#each MEAL_TAGS as t (t)}
				<span class="flex items-center gap-2 text-gray-700">
					<span class="h-3.5 w-6 rounded-sm {TAG_STYLES[t].swatch}"></span>
					{TAG_LABELS[t]}
				</span>
			{/each}
			<span class="flex items-center gap-2 text-gray-700">
				<span
					class="h-3.5 w-6 rounded-sm bg-gray-200 shadow-[inset_3px_0_0_0_var(--color-ec-error)]"
				></span>
				Jemand kann das so nicht essen
			</span>
			<span class="ml-auto text-gray-400">
				Block anklicken öffnet das Menü{locked ? '' : ' · ziehen verschiebt es'}
			</span>
		</div>
	{/if}
</div>
