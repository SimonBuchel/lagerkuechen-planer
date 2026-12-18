<script lang="ts">
	import { resolve } from '$app/paths';
	import { ensurePlan, session } from '$lib/stores/session.svelte';
	import {
		autoAssign,
		buildPlan,
		recipeById,
		recipesForSlot,
		SLOT_LABELS,
		type AutoAssignOptions
	} from '$lib/menu/plan';
	import { habitLabel } from '$lib/diet/habits';
	import { totalHeadcount } from '$lib/quantities/scale';
	import { planOptionsFor, ruleHitsFor } from '$lib/menu/autoplan';
	import { varietyWarnings } from '$lib/rules/checks';
	import { computeBudget } from '$lib/budget/budget';
	import { CAMP_TYPE_LABELS, SEASON_LABELS, sortRecipesSmart, vegiShare } from '$lib/menu/diet';
	import { buildRecipeCatalog, type AiAssignment, type AiPlanInput } from '$lib/menu/ai';
	import { page } from '$app/state';
	import MealRow from './MealRow.svelte';
	import { buildDayViews, mealOrdinal, visibleMeals, type DayView } from './days';
	import { EMPTY_FILTER, filterIsEmpty, matchesFilter, type MenuFilter } from './filter';
	import { memberLabel } from '$lib/members';
	import { refreshMembers } from '$lib/client/camp-sync';
	import {
		MEAL_STATUSES,
		MEAL_TAGS,
		STATUS_LABELS,
		TAG_LABELS,
		TAG_STYLES,
		effectiveTag,
		readMeta,
		type MealMeta,
		type MealTag
	} from '$lib/menu/meta';
	import type { CampMember } from '$lib/client/camps';
	import type { MealView } from './types';
	import type { MealSlot } from '$lib/rules/types';

	const program = $derived(session.program);
	const plan = $derived(session.plan);
	const ctx = session.context;

	const heads = $derived(totalHeadcount(ctx.groups));
	const vegi = $derived(vegiShare(ctx.diet.vegetarisch, ctx.diet.vegan, heads));
	/** Portions that need a meat-free variant (vegetarians + vegans). */
	const vegiCount = $derived(ctx.diet.vegetarisch + ctx.diet.vegan);

	const ruleHits = $derived(program ? ruleHitsFor(program) : []);

	/** The planning policy itself lives in `lib/menu/autoplan`, not in this view. */
	function planOptions(): AutoAssignOptions {
		if (!program) return {};
		return planOptionsFor(program, ctx, ruleHits);
	}

	/**
	 * Who is on the camp, if the layout has not already fetched them.
	 *
	 * The filter cannot offer a person it has never heard of, and an empty
	 * list here means a list with nobody in it -- not even the owner, who is
	 * always a member. Asked once: a failed fetch leaves the list empty, and
	 * retrying on that emptiness would spin.
	 */
	let membersAsked = $state(false);
	$effect(() => {
		const id = session.campId;
		if (!id || membersAsked || session.members.length > 0) return;
		membersAsked = true;
		void refreshMembers(id);
	});

	// A plan is created with the import; this only repairs a missing or stale one.
	$effect(() => {
		if (program) {
			ensurePlan();
		}
	});

	// Add an optional meal (Zvieri/Dessert/Snack) to a single day on demand.
	function addSlot(dayIndex: number, slot: MealSlot) {
		if (!session.plan) return;
		const ranked = sortRecipesSmart(recipesForSlot(slot), {
			share: vegi,
			season: ctx.season,
			campType: ctx.campType,
			allergies: ctx.allergies
		});
		const best =
			ranked.find((r) => !(r.cooking.brauchtOfen && !ctx.equipment.backofen)) ?? ranked[0];
		if (best) session.plan.days[dayIndex].slots[slot] = best.id;
	}

	const budget = $derived.by(() =>
		plan
			? computeBudget(plan, {
					groups: ctx.groups,
					diet: ctx.diet,
					activity: ctx.activity,
					budgetPerPersonDay: ctx.budgetPerPersonDay
				})
			: null
	);

	const variety = $derived.by(() => {
		if (!plan) return [];
		return varietyWarnings(
			plan.days.map((d) => [d.slots.zmittag, d.slots.znacht].filter((x): x is string => x !== null))
		);
	});

	/**
	 * What the list is narrowed to.
	 *
	 * Not persisted: a filter is a question you are asking right now, and a
	 * plan that comes back filtered tomorrow is a plan with meals missing.
	 */
	let filter = $state<MenuFilter>({ ...EMPTY_FILTER });

	let menuOpen = $state(false);

	/**
	 * The signed-in account, so "nur meine" needs no account picker.
	 *
	 * Compared case-insensitively: the cookie carries the address the way it
	 * was typed at sign-in, the row carries the way it was typed at sign-up,
	 * and one capital letter between them used to hide the button entirely.
	 */
	const me = $derived.by(() => {
		const mine = String(page.data.email ?? '')
			.trim()
			.toLowerCase();
		if (!mine) return null;
		return session.members.find((m) => m.email.trim().toLowerCase() === mine)?.accountId ?? null;
	});

	/** The day's meals that survive the filter — and whether any did. */
	function shownMeals(day: DayView): MealView[] {
		if (filterIsEmpty(filter)) return visibleMeals(day);
		return visibleMeals(day).filter(
			(m) =>
				m.recipe !== null &&
				matchesFilter(filter, readMeta(plan, day.index, m.slot), tagFor(day.index, m))
		);
	}

	function tagFor(dayIndex: number, meal: MealView): MealTag {
		return effectiveTag(readMeta(plan, dayIndex, meal.slot), meal.diet?.profile ?? null);
	}

	/** Who is responsible for a meal, in the order the camp lists its people. */
	function cooksFor(meta: MealMeta): CampMember[] {
		return session.members.filter((m) => meta.cooks.includes(m.accountId));
	}

	const days = $derived(buildDayViews(program, plan, ctx, ruleHits));

	/** How many meals the filter leaves, so an empty result can say so. */
	const matches = $derived(days.reduce((n, day) => n + shownMeals(day).length, 0));

	/**
	 * The days worth drawing.
	 *
	 * A filtered plan shows the meals that match and nothing else: a day
	 * header with no meals under it, still carrying its gap warnings, reads
	 * as a day where nobody eats rather than as a day the filter skipped.
	 */
	const shownDays = $derived(
		filterIsEmpty(filter) ? days : days.filter((day) => shownMeals(day).length > 0)
	);

	const largestKettle = $derived(
		ctx.equipment.kesselLiter.length ? Math.max(...ctx.equipment.kesselLiter) : 0
	);
	const equipIssues = $derived(
		days.flatMap((d) => d.meals).filter((m) => m.equip && m.equip.length > 0).length
	);

	const aiConfigured = $derived(page.data.aiConfigured === true);
	let aiLoading = $state(false);
	let aiError = $state<string | null>(null);

	// Optional smarter planner (Phase 6): ask Claude for an assignment, then let
	// the deterministic autoAssign fill any slot the model left empty.
	async function smartPlan() {
		if (!program) return;
		aiLoading = true;
		aiError = null;
		try {
			const body: AiPlanInput = {
				days: program.days.map((d, i) => ({
					index: i,
					date: d.date,
					label: `Tag ${i + 1}`,
					activities: (ruleHits[i] ?? []).map((h) => h.label)
				})),
				heads,
				vegiPercent: Math.round(vegi * 100),
				vegiPortions: vegiCount,
				season: SEASON_LABELS[ctx.season],
				campType: CAMP_TYPE_LABELS[ctx.campType],
				dietSummary: `${ctx.diet.vegetarisch} vegetarisch, ${ctx.diet.vegan} vegan, ${ctx.diet.halal} halal, ${ctx.diet.koscher} koscher`,
				allergies: ctx.allergies.map((a) => ({
					pseudonym: a.pseudonym,
					severity: a.severity,
					allergens: a.allergens,
					habits: (a.habits ?? []).map(habitLabel)
				})),
				budgetTarget: ctx.budgetPerPersonDay,
				catalog: buildRecipeCatalog()
			};
			const res = await fetch('/api/ai-plan', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body)
			});
			const data = await res.json();
			if (!res.ok) {
				aiError = data.error ?? 'KI-Planung fehlgeschlagen.';
				return;
			}
			const assignment = data.assignment as AiAssignment;
			const base = buildPlan(program);
			assignment.days.forEach((slots, i) => {
				if (!base.days[i]) return;
				for (const [slot, id] of Object.entries(slots)) {
					if (id) base.days[i].slots[slot as MealSlot] = id;
				}
			});
			session.plan = autoAssign(base, planOptions());
		} catch {
			aiError = 'Netzwerkfehler – bitte erneut versuchen.';
		} finally {
			aiLoading = false;
		}
	}

	function regenerate() {
		if (program) session.plan = autoAssign(buildPlan(program), planOptions());
	}
	function clearAll() {
		if (program) session.plan = buildPlan(program);
	}
</script>

<svelte:head><title>Menüplan – Lagerküchen-Planer</title></svelte:head>

<div class="mx-auto max-w-6xl px-4 py-8">
	{#if !program}
		<h1 class="text-2xl font-semibold tracking-tight text-white">Menüplan</h1>
		<div class="ec-card mt-6 p-6">
			<p class="text-gray-700">Noch kein Programm geladen.</p>
			<a href={resolve('/import')} class="ec-btn ec-btn--primary mt-4 inline-flex">Zum Import →</a>
		</div>
	{:else if plan}
		<!--
			The plan's own title bar, as eCamp heads its programme: what this
			is, which camp, and a ⋮ for what acts on the whole plan. The row
			of five buttons that used to sit here is in that menu now.
		-->
		<div class="ec-card ec-card--overflow relative flex items-center gap-3 px-4 py-2.5">
			<h1 class="text-lg font-semibold text-gray-900">Menüplan</h1>
			<span class="flex-1 truncate text-center text-sm text-gray-600">
				{session.campName ?? 'Lager'}
			</span>
			<button
				type="button"
				class="rounded-full px-2 py-1 text-lg leading-none text-gray-500 hover:bg-gray-100"
				aria-label="Menü"
				aria-expanded={menuOpen}
				onclick={() => (menuOpen = !menuOpen)}>⋮</button
			>
			{#if menuOpen}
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
						href={resolve('/kalender')}
						class="block px-4 py-2 text-sm hover:bg-gray-50"
						role="menuitem">📅 Als Kalender zeigen</a
					>
					<button
						type="button"
						class="block w-full px-4 py-2 text-left text-sm hover:bg-gray-50"
						role="menuitem"
						onclick={() => {
							menuOpen = false;
							regenerate();
						}}>↻ Neu vorschlagen</button
					>
					{#if aiConfigured}
						<button
							type="button"
							class="block w-full px-4 py-2 text-left text-sm hover:bg-gray-50 disabled:opacity-50"
							role="menuitem"
							disabled={aiLoading}
							onclick={() => {
								menuOpen = false;
								smartPlan();
							}}>{aiLoading ? 'KI plant …' : '✨ Smart-Plan (KI)'}</button
						>
					{/if}
					<a
						href={resolve('/admin')}
						class="block px-4 py-2 text-sm hover:bg-gray-50"
						role="menuitem">⚙️ Admin</a
					>
					<div class="my-1 border-t border-gray-100"></div>
					<button
						type="button"
						class="block w-full px-4 py-2 text-left text-sm text-ec-error hover:bg-gray-50"
						role="menuitem"
						onclick={() => {
							menuOpen = false;
							clearAll();
						}}>Menüplan leeren</button
					>
				</div>
			{/if}
		</div>

		<!--
			The questions a leader asks of forty meals: what am I cooking,
			what is still not bought, which of these are vegetarian.
		-->
		<div class="ec-card mt-3 flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm">
			{#if me}
				<button
					class="rounded-full px-3 py-1 text-sm font-medium {filter.cook === me
						? 'bg-ec-primary text-white'
						: 'bg-gray-100 text-gray-600 hover:bg-gray-200'}"
					onclick={() => (filter.cook = filter.cook === me ? null : me)}>Nur meine</button
				>
			{/if}
			<select
				class="rounded-lg border-gray-300 py-1 text-sm"
				aria-label="Verantwortlich"
				bind:value={filter.cook}
			>
				<option value={null}>Alle Verantwortlichen</option>
				{#each session.members as m (m.accountId)}
					<option value={m.accountId}>{memberLabel(m)}</option>
				{/each}
			</select>
			<select
				class="rounded-lg border-gray-300 py-1 text-sm"
				aria-label="Status"
				bind:value={filter.status}
			>
				<option value={null}>Jeder Status</option>
				{#each MEAL_STATUSES as st (st)}<option value={st}>{STATUS_LABELS[st]}</option>{/each}
			</select>
			<select
				class="rounded-lg border-gray-300 py-1 text-sm"
				aria-label="Art"
				bind:value={filter.tag}
			>
				<option value={null}>Jede Art</option>
				{#each MEAL_TAGS as t (t)}<option value={t}>{TAG_LABELS[t]}</option>{/each}
			</select>
			{#if !filterIsEmpty(filter)}
				<span class="text-xs text-gray-500">{matches} Menü{matches === 1 ? '' : 's'}</span>
				<button
					class="ec-btn ec-btn--text ml-auto text-xs"
					onclick={() => (filter = { ...EMPTY_FILTER })}>Filter aufheben</button
				>
			{:else}
				<span class="ml-auto text-xs text-gray-400">
					{heads} Personen · {ctx.diet.vegetarisch} vegetarisch · {ctx.diet.vegan} vegan{#if budget}
						· CHF {budget.plannedPerPersonDay.toFixed(2)}/Pers./Tag{/if}
				</span>
			{/if}
		</div>

		{#if aiError}
			<div class="ec-card mt-3 px-4 py-2.5 text-sm text-ec-error" role="status">{aiError}</div>
		{/if}

		<p class="mt-3 text-xs text-white/55">
			{ctx.campType === 'zelt' ? 'Zeltlager' : 'Hauslager'} ·
			{ctx.equipment.backofen ? 'mit Ofen' : 'ohne Ofen'} · grösster Kessel {largestKettle} l{#if equipIssues > 0}
				· <span class="font-medium text-ec-warning"
					>{equipIssues} Gericht{equipIssues === 1 ? '' : 'e'} passt nicht zur Ausstattung</span
				>{/if}
		</p>

		{#if variety.length && filterIsEmpty(filter)}
			<div class="ec-card mt-3 flex flex-wrap gap-1.5 px-4 py-2.5">
				{#each variety as v (`${v.day}-${v.dish}`)}
					<span class="rounded-full bg-amber-50 px-2.5 py-1 text-xs text-amber-800">
						{recipeById(v.dish)?.name ?? v.dish}: Tag {v.clashesWith + 1} und Tag {v.day + 1}
					</span>
				{/each}
			</div>
		{/if}

		<!--
			The list, in eCamp's shape: one card, a grey header per day, and a
			row per meal. Clicking a row opens the meal; nothing is edited here.
		-->
		<div class="ec-card mt-6">
			{#each shownDays as day (day.index)}
				<section id="tag-{day.index}">
					<header
						class="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 bg-gray-50 px-4 py-2"
					>
						<h2 class="text-sm font-semibold text-gray-700">
							Tag {day.index + 1}{day.date ? ` · ${day.date}` : ''}
						</h2>
						<div class="flex flex-wrap gap-1">
							{#each ruleHits[day.index] ?? [] as h (h.ruleId)}
								<span
									class="rounded-full px-2 py-0.5 text-xs font-medium {h.confidence === 'sicher'
										? 'bg-ec-primary/10 text-ec-primary'
										: 'bg-gray-100 text-gray-600'}"
									title={h.triggeredBy}>{h.label}</span
								>
							{/each}
						</div>
					</header>

					{#if day.notes.length || day.gaps.length}
						<div class="flex flex-wrap gap-1.5 border-b border-gray-50 px-4 py-1.5">
							{#each day.gaps as g, i (i)}
								<span class="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800">{g}</span>
							{/each}
							{#each day.notes as n, i (i)}
								<span
									class="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600"
									title={n.rule}>{n.reason}</span
								>
							{/each}
						</div>
					{/if}

					<ul class="divide-y divide-gray-100">
						{#each shownMeals(day) as m (m.slot)}
							<li>
								<MealRow
									meal={m}
									dayIndex={day.index}
									ordinal={mealOrdinal(plan, day.index, m.slot)}
									meta={readMeta(plan, day.index, m.slot)}
									tag={tagFor(day.index, m)}
									cooks={cooksFor(readMeta(plan, day.index, m.slot))}
								/>
							</li>
						{/each}
					</ul>

					{#if filterIsEmpty(filter) && day.meals.some((m) => !m.core && !m.recipe)}
						<div class="flex flex-wrap items-center gap-2 border-t border-gray-100 px-4 py-2">
							<span class="text-xs text-gray-400">Ergänzen:</span>
							{#each day.meals.filter((m) => !m.core && !m.recipe) as m (m.slot)}
								<button
									class="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600 hover:bg-gray-200"
									onclick={() => addSlot(day.index, m.slot)}>+ {SLOT_LABELS[m.slot]}</button
								>
							{/each}
						</div>
					{/if}
				</section>
			{/each}

			{#if shownDays.length === 0}
				<p class="px-4 py-6 text-center text-sm text-gray-500">Kein Menü passt zum Filter.</p>
			{/if}
		</div>

		<!--
			The strip down the left of each row is the only thing on this page
			with no caption, so it gets one -- the same legend the calendar
			carries, in the same words, because it is the same colour code.
		-->
		<div class="ec-card mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 text-xs">
			{#each MEAL_TAGS as t (t)}
				<span class="flex items-center gap-2 text-gray-700">
					<span class="h-3.5 w-1.5 rounded-full {TAG_STYLES[t].swatch}"></span>
					{TAG_LABELS[t]}
				</span>
			{/each}
			<span class="flex items-center gap-2 text-gray-700"
				><span>⚠️</span> Küche oder Allergien prüfen</span
			>
			<span class="ml-auto text-gray-400">Zeile anklicken öffnet das Menü</span>
		</div>
	{/if}
</div>
