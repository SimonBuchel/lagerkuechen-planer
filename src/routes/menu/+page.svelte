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
	import { buildDayViews, mealOrdinal, visibleMeals } from './days';
	import { effectiveTag, readMeta, type MealMeta, type MealTag } from '$lib/menu/meta';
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

	function tagFor(dayIndex: number, meal: MealView): MealTag {
		return effectiveTag(readMeta(plan, dayIndex, meal.slot), meal.diet?.profile ?? null);
	}

	/** Who is responsible for a meal, in the order the camp lists its people. */
	function cooksFor(meta: MealMeta): CampMember[] {
		return session.members.filter((m) => meta.cooks.includes(m.accountId));
	}

	const days = $derived(buildDayViews(program, plan, ctx, ruleHits));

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
		<!-- Summary bar -->
		<div class="ec-card flex flex-wrap items-center gap-6 p-4">
			<div>
				<div class="text-xl font-semibold">{heads}</div>
				<div class="text-[10px] tracking-wide text-black/60 uppercase">Personen</div>
			</div>
			<div>
				<div class="text-xl font-semibold">{ctx.diet.vegetarisch}</div>
				<div class="text-[10px] tracking-wide text-black/60 uppercase">Vegetarisch</div>
			</div>
			<div>
				<div class="text-xl font-semibold">{ctx.diet.vegan}</div>
				<div class="text-[10px] tracking-wide text-black/60 uppercase">Vegan</div>
			</div>
			{#if budget}
				<div>
					<div
						class="text-xl font-semibold {budget.plannedPerPersonDay <= budget.targetPerPersonDay
							? 'text-ec-success'
							: 'text-ec-warning'}"
					>
						CHF {budget.plannedPerPersonDay.toFixed(2)}
					</div>
					<div class="text-[10px] tracking-wide text-black/60 uppercase">
						geplant/Pers./Tag · Ziel {budget.targetPerPersonDay}
					</div>
				</div>
			{/if}
			<div class="ml-auto flex flex-wrap gap-2">
				<a href={resolve('/admin')} class="ec-btn ec-btn--outlined">⚙️ Admin</a>
				{#if aiConfigured}
					<button
						class="rounded-lg bg-amber-400 px-3 py-1.5 text-sm font-semibold text-gray-900 hover:bg-amber-300 disabled:opacity-50"
						onclick={smartPlan}
						disabled={aiLoading}
						title="Menüplan von Claude nach Programm, Ernährung und Allergien optimieren"
						>{aiLoading ? 'KI plant …' : '✨ Smart-Plan (KI)'}</button
					>
				{/if}
				<button class="ec-btn ec-btn--outlined" onclick={regenerate}>Neu vorschlagen</button>
				<button class="ec-btn ec-btn--outlined" onclick={clearAll}>Leeren</button>
				<a
					href={resolve('/einkauf')}
					class="rounded-lg bg-ec-success px-3 py-1.5 text-sm font-semibold hover:brightness-95"
					>Einkauf & Budget →</a
				>
			</div>
		</div>

		{#if aiError}
			<div class="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
				{aiError}
			</div>
		{/if}

		<p class="mt-3 text-sm text-white/75">
			Mengen gelten <strong>pro Person</strong> und sind auf {heads} Personen hochgerechnet. Jede Zuteilung
			ist ein Vorschlag – klick ein Menü an, um es zu ändern.
			<br />
			<span class="text-white/55">
				Küche: {ctx.campType === 'zelt' ? 'Zeltlager' : 'Hauslager'} ·
				{ctx.equipment.backofen ? 'mit Ofen' : 'ohne Ofen'} · grösster Kessel {largestKettle} l
			</span>
			{#if equipIssues > 0}
				<span class="font-medium text-red-600"
					>· {equipIssues} Gericht(e) mit Ausstattungs-Hinweis</span
				>
			{/if}
			{#if aiConfigured}
				<span class="text-gray-400">Mit «✨ Smart-Plan (KI)» optimiert Claude die Auswahl.</span>
			{/if}
		</p>

		{#if variety.length}
			<ul
				class="mt-3 space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
			>
				{#each variety as v (`${v.day}-${v.dish}`)}
					<li>
						⚠️ «{recipeById(v.dish)?.name ?? v.dish}» wiederholt sich innerhalb von 4 Tagen (Tag {v.clashesWith +
							1} → Tag {v.day + 1}).
					</li>
				{/each}
			</ul>
		{/if}

		<!--
			The list, in eCamp's shape: one card, a grey header per day, and a
			row per meal. Clicking a row opens the meal; nothing is edited here.
		-->
		<div class="ec-card mt-6">
			{#each days as day (day.index)}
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
						<div class="border-b border-gray-50 px-4 py-2 text-xs text-amber-800">
							{#each day.notes as n, i (i)}<div>
									💡 {n.reason} <span class="text-amber-400">({n.rule})</span>
								</div>{/each}
							{#each day.gaps as g, i (i)}<div>⚠️ {g}</div>{/each}
						</div>
					{/if}

					<ul class="divide-y divide-gray-100">
						{#each visibleMeals(day) as m (m.slot)}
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

					{#if day.meals.some((m) => !m.core && !m.recipe)}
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
		</div>
	{/if}
</div>
