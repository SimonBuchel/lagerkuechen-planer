<script lang="ts">
	import { resolve } from '$app/paths';
	import { ensurePlan, session } from '$lib/stores/session.svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import {
		isStringArray,
		readJson,
		readUnknownJson,
		removeKey,
		writeJson
	} from '$lib/storage/local';
	import { sanitizeSources, splitBySource, toggleSource } from '$lib/shopping/sources';
	import {
		anyAssigned,
		assign,
		customListId,
		groupByList,
		listOf,
		memberListId,
		pruneAssignments,
		sanitizeAssignments,
		sanitizeLists,
		type CustomList,
		type ListId,
		type ListOption
	} from '$lib/shopping/lists';
	import { memberLabel } from '$lib/members';
	import { markCampDirty } from '$lib/client/autosave.svelte';
	import { buildShoppingList } from '$lib/shopping/aggregate';
	import {
		allItems,
		byStoreCategory,
		byUsageDay,
		itemCount,
		itemKey,
		mergeAcrossRuns
	} from '$lib/shopping/views';
	import { STORE_LABELS } from '$lib/shopping/types';
	import { SLOT_LABELS } from '$lib/menu/plan';
	import { computeBudget } from '$lib/budget/budget';

	type View = 'einkaufstag' | 'lebensmittel' | 'gebrauchstag' | 'listen';
	const VIEWS: { key: View; label: string; hint: string }[] = [
		{
			key: 'einkaufstag',
			label: '🛒 Nach Einkaufstag',
			hint: ''
		},
		{
			key: 'lebensmittel',
			label: '🥕 Nach Lebensmittel',
			hint: 'Alles in Laden-Reihenfolge: Früchte & Gemüse, Brot, Kühlung, Fleisch, Trocken …'
		},
		{
			key: 'gebrauchstag',
			label: '📅 Nach Gebrauchstag',
			hint: 'Was an welchem Datum gebraucht wird – zum Bereitstellen in der Küche.'
		},
		{
			key: 'listen',
			label: '👥 Nach Liste',
			hint: 'Wer holt was. Zuteilen ist freiwillig – alles Nichtzugeteilte bleibt auf der normalen Einkaufsliste.'
		}
	];

	let view = $state<View>('einkaufstag');

	const plan = $derived(session.plan);
	const program = $derived(session.program);
	const ctx = session.context;

	// A plan is normally created at import time; this repairs a missing or stale
	// one so the page works no matter which route the user took to get here.
	$effect(() => {
		ensurePlan();
	});

	const shopping = $derived.by(() => {
		if (!plan) return null;
		return buildShoppingList(
			plan,
			{
				groups: ctx.groups,
				diet: ctx.diet,
				activity: ctx.activity,
				equipment: ctx.equipment,
				allergies: ctx.allergies
			},
			{ dates: program?.days.map((d) => d.date) }
		);
	});

	const totalItems = $derived(shopping ? itemCount(shopping) : 0);
	const categoryView = $derived(shopping ? byStoreCategory(shopping) : []);
	const dayView = $derived(shopping ? byUsageDay(shopping, SLOT_LABELS) : []);

	const budget = $derived.by(() => {
		if (!plan) return null;
		return computeBudget(plan, {
			groups: ctx.groups,
			diet: ctx.diet,
			activity: ctx.activity,
			budgetPerPersonDay: ctx.budgetPerPersonDay
		});
	});

	// Offline check state, persisted in localStorage. The key is the same in
	// every view, so ticking an item in one view ticks it everywhere.
	const STORAGE_KEY = 'einkauf-checked';
	const checked = new SvelteSet<string>();

	$effect(() => {
		for (const key of readJson(STORAGE_KEY, isStringArray) ?? []) checked.add(key);
	});

	// The ticks live outside the session store, so the autosave cannot see
	// them change. Saying so is what gets them onto the server with the rest.
	function persistChecks() {
		writeJson(STORAGE_KEY, [...checked]);
		markCampDirty();
	}

	function toggle(key: string) {
		if (checked.has(key)) checked.delete(key);
		else checked.add(key);
		persistChecks();
	}

	function clearChecks() {
		checked.clear();
		removeKey(STORAGE_KEY);
		markCampDirty();
	}

	/**
	 * What the Pfadi already owns.
	 *
	 * Marked by name, not by position — the stockroom has bouillon, not
	 * «die Bouillon vom Grosseinkauf». One mark covers every run.
	 */
	const SOURCE_KEY = 'einkauf-herkunft';
	// Read once at startup, then owned by this page: nothing else writes it.
	let sources = $state<Set<string>>(sanitizeSources(readJson(SOURCE_KEY, isStringArray)));

	function flipSource(name: string) {
		sources = toggleSource(sources, name);
		writeJson(SOURCE_KEY, [...sources]);
		markCampDirty();
	}

	/**
	 * Who holds which part of the shopping.
	 *
	 * Both halves are this page's own, like the stockroom marks above: the
	 * lists a camp invents and the items it hands out are shopping, not
	 * planning, and nothing else reads them.
	 */
	const LISTS_KEY = 'einkauf-listen';
	const ASSIGN_KEY = 'einkauf-zuordnung';

	let customLists = $state<CustomList[]>(sanitizeLists(readUnknownJson(LISTS_KEY)));
	let assignments = $state<Map<string, ListId>>(sanitizeAssignments(readUnknownJson(ASSIGN_KEY)));
	let newListName = $state('');

	/** Every list an item can go on: the camp's people, then the hand-made ones. */
	const listOptions = $derived<ListOption[]>([
		...session.members.map((m) => ({ id: memberListId(m.accountId), label: memberLabel(m) })),
		...customLists.map((l) => ({ id: customListId(l.id), label: l.name }))
	]);

	function persistLists() {
		writeJson(LISTS_KEY, customLists);
		writeJson(ASSIGN_KEY, [...assignments]);
		markCampDirty();
	}

	function setList(name: string, list: ListId | null) {
		assignments = assign(assignments, name, list);
		persistLists();
	}

	function addList() {
		const name = newListName.trim().slice(0, 60);
		if (!name) return;
		// An id of its own, so two lists may share a name without merging.
		customLists = [...customLists, { id: crypto.randomUUID(), name }];
		newListName = '';
		persistLists();
	}

	/** Deleting a list returns its items to the plain one rather than hiding them. */
	function removeList(id: string) {
		customLists = customLists.filter((l) => l.id !== id);
		assignments = pruneAssignments(
			assignments,
			listOptions.filter((o) => o.id !== customListId(id)).map((o) => o.id)
		).assignments;
		persistLists();
	}

	/** The buy half, grouped by who is fetching it. */
	/**
	 * The buy half, each ingredient once, grouped by who is fetching it.
	 *
	 * Merged across the runs first: whoever fetches the potatoes fetches all
	 * of them, and three lines of «Kartoffeln» from three shopping days is a
	 * worse answer to «what do I buy» than one line with the total.
	 */
	const listView = $derived.by(() => {
		if (!shopping) return [];
		const merged = mergeAcrossRuns(splitBySource(allItems(shopping), sources).buy);
		return groupByList(merged, assignments, listOptions);
	});

	/** Everything marked, as rows to pack rather than rows to buy. */
	const fromStore = $derived.by(() => {
		if (!shopping) return [];
		return splitBySource(allItems(shopping), sources).fetch;
	});

	const checkedCount = $derived.by(() => {
		if (!shopping) return 0;
		let n = 0;
		for (const run of shopping.runs)
			for (const cat of run.byCategory)
				for (const item of cat.items) if (checked.has(itemKey(run.id, item.name, item.unit))) n++;
		return n;
	});

	function fmt(amount: number, unit: 'g' | 'ml' | 'stk'): string {
		if (unit === 'stk') return `${Math.round(amount)} Stk`;
		if (unit === 'g')
			return amount >= 1000 ? `${(amount / 1000).toFixed(2)} kg` : `${Math.round(amount)} g`;
		return amount >= 1000 ? `${(amount / 1000).toFixed(2)} l` : `${Math.round(amount)} ml`;
	}

	function dateLabel(iso: string | null): string {
		if (!iso) return '';
		const d = new Date(iso);
		if (Number.isNaN(d.getTime())) return iso;
		const wd = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][d.getDay()];
		return `${wd} ${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
	}

	/** The active view as plain text, for WhatsApp. */
	function asText(): string {
		if (!shopping) return '';
		const lines: string[] = [];
		if (view === 'gebrauchstag') {
			lines.push('*Was wird wann gebraucht*', '');
			for (const day of dayView) {
				lines.push(`*Tag ${day.dayIndex + 1}${day.date ? ` · ${dateLabel(day.date)}` : ''}*`);
				for (const need of day.needs) {
					lines.push(`• ${need.name}: ${fmt(need.amount, need.unit)}`);
				}
				lines.push('');
			}
			return lines.join('\n');
		}
		lines.push('*Einkaufsliste – Lagerküchen-Planer*', '');
		if (view === 'lebensmittel') {
			for (const group of categoryView) {
				lines.push(`*${group.label}*`);
				for (const item of group.items) {
					lines.push(`• ${item.packs} × ${item.packLabel} ${item.name}`);
				}
				lines.push('');
			}
			return lines.join('\n');
		}
		for (const run of shopping.runs) {
			lines.push(`*${run.label}*`);
			for (const cat of run.byCategory) {
				lines.push(`_${STORE_LABELS[cat.category]}_`);
				for (const item of cat.items) {
					lines.push(`• ${item.packs} × ${item.packLabel} ${item.name}`);
				}
			}
			lines.push('');
		}
		return lines.join('\n');
	}

	function asCsv(): string {
		if (view === 'gebrauchstag') {
			const rows = [['Tag', 'Datum', 'Kategorie', 'Zutat', 'Menge', 'Mahlzeiten', 'Einkauf']];
			for (const day of dayView) {
				for (const need of day.needs) {
					rows.push([
						`Tag ${day.dayIndex + 1}`,
						day.date ?? '',
						STORE_LABELS[need.category],
						need.name,
						fmt(need.amount, need.unit),
						need.meals.join(' / '),
						need.runLabel
					]);
				}
			}
			return toCsv(rows);
		}
		const rows = [['Einkauf', 'Kategorie', 'Artikel', 'Anzahl', 'Gebinde', 'Bedarf', 'Gekauft']];
		for (const run of shopping?.runs ?? []) {
			for (const cat of run.byCategory) {
				for (const item of cat.items) {
					rows.push([
						run.label,
						STORE_LABELS[cat.category],
						item.name,
						String(item.packs),
						item.packLabel,
						fmt(item.needed, item.unit),
						fmt(item.purchased, item.unit)
					]);
				}
			}
		}
		return toCsv(rows);
	}

	function toCsv(rows: string[][]): string {
		return rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
	}

	function download(content: string, filename: string, type: string) {
		const blob = new Blob([content], { type });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = filename;
		a.click();
		URL.revokeObjectURL(url);
	}

	let copied = $state(false);
	async function copyWhatsApp() {
		try {
			await navigator.clipboard.writeText(asText());
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			download(asText(), 'einkaufsliste.txt', 'text/plain');
		}
	}

	const activeHint = $derived(VIEWS.find((v) => v.key === view)?.hint ?? '');
</script>

<svelte:head>
	<title>Einkauf &amp; Budget – Lagerküchen-Planer</title>
</svelte:head>

<div class="mx-auto max-w-5xl px-4 py-8">
	{#if !plan}
		<h1 class="text-2xl font-semibold tracking-tight text-white">Einkauf &amp; Budget</h1>
		<div class="ec-card mt-6 p-6 text-gray-700">
			Kein Menüplan vorhanden.
			<a class="font-medium text-ec-primary hover:underline" href={resolve('/menu')}
				>Zum Menüplan →</a
			>
		</div>
	{:else}
		<!-- Summary bar -->
		<div class="ec-card flex flex-wrap items-center gap-6 p-4">
			{#if budget}
				<div>
					<div class="text-xl font-semibold">CHF {budget.plannedTotal.toFixed(2)}</div>
					<div class="text-[10px] tracking-wide text-black/60 uppercase">Einkauf total geplant</div>
				</div>
				<div>
					<div
						class="text-xl font-bold {budget.plannedPerPersonDay <= budget.targetPerPersonDay
							? 'text-ec-success'
							: 'text-orange-300'}"
					>
						CHF {budget.plannedPerPersonDay.toFixed(2)}
					</div>
					<div class="text-[10px] tracking-wide text-black/60 uppercase">
						pro Pers./Tag · Ziel {budget.targetPerPersonDay.toFixed(2)}
					</div>
				</div>
			{/if}
			<div>
				<div class="text-xl font-semibold">
					{checkedCount}<span class="text-sm text-gray-400">/{totalItems}</span>
				</div>
				<div class="text-[10px] tracking-wide text-black/60 uppercase">abgehakt</div>
			</div>
			<div class="ml-auto flex flex-wrap gap-2">
				<a href={resolve('/menu')} class="ec-btn ec-btn--outlined">Menüplan</a>
				<button
					class="ec-btn ec-btn--outlined"
					onclick={() => download(asCsv(), 'einkaufsliste.csv', 'text/csv')}>CSV</button
				>
				<button
					class="rounded-lg bg-ec-success px-3 py-1.5 text-sm font-semibold hover:brightness-95"
					onclick={copyWhatsApp}>{copied ? 'Kopiert ✓' : 'WhatsApp-Text'}</button
				>
			</div>
		</div>

		<!-- View switcher -->
		<div class="mt-5">
			<div class="flex flex-wrap gap-1 rounded-xl bg-gray-100 p-1">
				{#each VIEWS as v (v.key)}
					<button
						class="flex-1 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition {view ===
						v.key
							? 'bg-white text-gray-900 shadow-sm'
							: 'text-gray-500 hover:text-gray-800'}"
						onclick={() => (view = v.key)}>{v.label}</button
					>
				{/each}
			</div>
			{#if activeHint}<p class="mt-2 text-sm text-white/70">{activeHint}</p>{/if}
		</div>

		<!--
			Only what a shopper does here. The pack sizes follow from the
			amounts (see shopping/packaging.ts) and the budget belongs to the
			camp, so both moved out of this page: a list you tick off is not
			the place to change what the camp costs.
		-->
		{#if checkedCount > 0}
			<div class="mt-4 flex justify-end">
				<button class="text-xs text-gray-400 hover:text-red-600" onclick={clearChecks}
					>Häkchen zurücksetzen</button
				>
			</div>
		{/if}

		{#if shopping}
			<!--
				Aus dem Materialraum.

				A marked item must not simply vanish from the list: then it
				stops being bought *and* stops being packed, which is worse
				than buying it twice. It becomes a packing list instead, with
				its own ticks, above everything that still has to be bought.
			-->
			{#if fromStore.length > 0}
				<section class="ec-card mt-6">
					<header
						class="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 bg-gray-50 px-4 py-2.5"
					>
						<h2 class="font-semibold text-gray-900">📦 Aus dem Materialraum mitnehmen</h2>
						<span class="text-xs text-gray-400">
							{fromStore.length} Position{fromStore.length === 1 ? '' : 'en'} · nicht einkaufen
						</span>
					</header>
					<ul class="divide-y divide-gray-50">
						{#each fromStore as item (item.key)}
							<li class="flex items-center gap-2 px-4 py-1.5 text-sm hover:bg-gray-50">
								<input
									type="checkbox"
									class="rounded"
									checked={checked.has(item.key)}
									onchange={() => toggle(item.key)}
								/>
								<span
									class={checked.has(item.key) ? 'text-gray-400 line-through' : 'text-gray-800'}
								>
									<strong>{fmt(item.needed, item.unit)}</strong>
									{item.name}
								</span>
								<button
									class="ml-auto rounded-full px-2 py-0.5 text-[11px] text-gray-400 hover:bg-gray-200 hover:text-gray-700"
									title="Doch einkaufen"
									onclick={() => flipSource(item.name)}>doch kaufen</button
								>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			<!-- ========== View 1: by shopping run ========== -->
			{#if view === 'einkaufstag'}
				<div class="mt-6 space-y-5">
					{#each shopping.runs as run (run.id)}
						<section class="ec-card">
							<header
								class="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 bg-gray-50 px-4 py-2.5"
							>
								<h2 class="font-semibold text-gray-900">🛒 {run.label}</h2>
								<span class="text-xs text-gray-400">
									{run.byCategory.reduce((n, c) => n + c.items.length, 0)} Positionen{#if run.fridgeLiters > 0}
										· Frischvolumen ~{run.fridgeLiters.toFixed(0)} l{/if}
								</span>
							</header>
							{#if run.fridgeWarning}
								<div class="border-b border-gray-50 bg-amber-50 px-4 py-2 text-xs text-amber-800">
									⚠️ {run.fridgeWarning}
								</div>
							{/if}
							{#each run.byCategory as cat (cat.category)}
								<div class="border-b border-gray-50 px-4 py-3 last:border-b-0">
									<div class="text-xs font-semibold text-gray-500 uppercase">
										{STORE_LABELS[cat.category]}
									</div>
									<ul class="mt-1.5 space-y-1">
										{#each splitBySource(cat.items, sources).buy as item (item.name + '|' + item.unit)}
											{@const key = itemKey(run.id, item.name, item.unit)}
											<li
												class="flex items-center gap-2 rounded-lg px-1 py-0.5 text-sm hover:bg-gray-50"
											>
												<input
													type="checkbox"
													class="rounded"
													checked={checked.has(key)}
													onchange={() => toggle(key)}
												/>
												<span
													class={checked.has(key) ? 'text-gray-400 line-through' : 'text-gray-800'}
												>
													<strong>{item.packs} × {item.packLabel}</strong>
													{item.name}
												</span>
												<span class="ml-auto flex items-center gap-2 text-xs text-gray-400">
													<span>Bedarf {fmt(item.needed, item.unit)}</span>
													<button
														class="rounded-full px-2 py-0.5 text-[11px] text-gray-400 hover:bg-gray-200 hover:text-gray-700"
														title="Haben wir schon im Materialraum – nicht einkaufen, nur mitnehmen"
														onclick={() => flipSource(item.name)}>haben wir</button
													>
												</span>
											</li>
										{/each}
									</ul>
								</div>
							{/each}
						</section>
					{/each}
				</div>

				<!-- ========== View 2: by food category ========== -->
			{:else if view === 'lebensmittel'}
				<div class="mt-6 space-y-5">
					{#each categoryView as group (group.category)}
						<section class="ec-card">
							<header
								class="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 bg-gray-50 px-4 py-2.5"
							>
								<h2 class="font-semibold text-gray-900">{group.label}</h2>
								<span class="text-xs text-gray-400">{group.items.length} Positionen</span>
							</header>
							<ul class="divide-y divide-gray-50">
								{#each splitBySource(group.items, sources).buy as item (item.key)}
									<li class="flex items-center gap-2 px-4 py-1.5 text-sm hover:bg-gray-50">
										<input
											type="checkbox"
											class="rounded"
											checked={checked.has(item.key)}
											onchange={() => toggle(item.key)}
										/>
										<span
											class={checked.has(item.key) ? 'text-gray-400 line-through' : 'text-gray-800'}
										>
											<strong>{item.packs} × {item.packLabel}</strong>
											{item.name}
										</span>
										<span class="ml-auto flex items-center gap-3 text-xs text-gray-400">
											<span class="hidden sm:inline">{item.runLabel}</span>
											<span>Bedarf {fmt(item.needed, item.unit)}</span>
										</span>
									</li>
								{/each}
							</ul>
						</section>
					{/each}
				</div>

				<!-- ========== View 3: by usage day ========== -->
			{:else if view === 'gebrauchstag'}
				<p class="mt-4 rounded-lg bg-ec-primary/5 px-3 py-2 text-xs text-ec-primary-dark">
					Hier stehen die Mengen, die an diesem Tag <strong>verbraucht</strong> werden – nicht die Gebinde,
					die du kaufst. Ein 5-kg-Sack Reis wird einmal gekauft und über mehrere Tage aufgebraucht. Zum
					Einkaufen die ersten beiden Ansichten nutzen.
				</p>
				<div class="mt-4 space-y-5">
					{#each dayView as day (day.dayIndex)}
						<section class="ec-card">
							<header
								class="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 bg-gray-50 px-4 py-2.5"
							>
								<h2 class="font-semibold text-gray-900">
									Tag {day.dayIndex + 1}
									{#if day.date}<span class="font-normal text-gray-500"
											>· {dateLabel(day.date)}</span
										>{/if}
								</h2>
								<span class="text-xs text-gray-400">{day.needs.length} Zutaten</span>
							</header>
							<ul class="divide-y divide-gray-50">
								{#each day.needs as need (need.name + need.unit)}
									<li class="flex flex-wrap items-baseline gap-x-2 px-4 py-1.5 text-sm">
										<span class="font-medium text-gray-800">{fmt(need.amount, need.unit)}</span>
										<span class="text-gray-800">{need.name}</span>
										<span class="text-xs text-gray-400">({STORE_LABELS[need.category]})</span>
										<span class="ml-auto text-xs text-gray-400">{need.meals.join(' · ')}</span>
									</li>
								{/each}
							</ul>
						</section>
					{/each}
				</div>

				<!-- ========== View 4: by list ========== -->
			{:else if view === 'listen'}
				<div class="mt-6 space-y-5">
					<!--
						The camp's own lists. Members are already here without being
						invented; this is for the rest -- «Getränke», «Migros Dienstag»,
						the neighbour who brings the eggs.
					-->
					<section class="ec-card px-4 py-3">
						<div class="flex flex-wrap items-center gap-2">
							<label class="text-sm font-medium text-gray-700" for="neue-liste">Eigene Liste</label>
							<input
								id="neue-liste"
								class="min-w-0 flex-1 rounded-lg border-gray-300 py-1 text-sm"
								placeholder="z. B. Getränke, Migros Dienstag"
								maxlength="60"
								bind:value={newListName}
								onkeydown={(e) => {
									if (e.key === 'Enter') {
										e.preventDefault();
										addList();
									}
								}}
							/>
							<button
								class="ec-btn ec-btn--primary"
								onclick={addList}
								disabled={!newListName.trim()}>Hinzufügen</button
							>
						</div>
						{#if customLists.length}
							<div class="mt-2 flex flex-wrap gap-1.5">
								{#each customLists as l (l.id)}
									<span
										class="inline-flex items-center gap-1 rounded-full bg-gray-100 py-1 pr-1 pl-2.5 text-xs text-gray-700"
									>
										{l.name}
										<button
											class="rounded-full px-1.5 text-gray-400 hover:bg-gray-200 hover:text-gray-700"
											title="Liste entfernen – ihre Posten kommen zurück auf die Einkaufsliste"
											onclick={() => removeList(l.id)}>×</button
										>
									</span>
								{/each}
							</div>
						{/if}
						{#if !anyAssigned(assignments)}
							<p class="mt-2 text-xs text-gray-500">
								Noch nichts zugeteilt – unten steht die ganz normale Einkaufsliste. Teile nur zu,
								was wirklich jemand anderes holt.
							</p>
						{/if}
					</section>

					{#each listView as group (group.id ?? '__plain')}
						<section class="ec-card">
							<header
								class="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 bg-gray-50 px-4 py-2.5"
							>
								<h2 class="font-semibold text-gray-900">
									{group.id === null ? '🛒' : group.id.startsWith('member:') ? '👤' : '📋'}
									{group.label}
								</h2>
								<span class="text-xs text-gray-400">{group.items.length} Positionen</span>
							</header>
							{#if group.items.length === 0}
								<p class="px-4 py-3 text-sm text-gray-500">Alles zugeteilt.</p>
							{:else}
								<ul class="divide-y divide-gray-50">
									{#each group.items as item (item.name + '|' + item.unit)}
										<li class="flex flex-wrap items-center gap-2 px-4 py-1.5 text-sm">
											<span class="text-gray-800">
												<strong>{item.packs} × {item.packLabel}</strong>
												{item.name}
											</span>
											<span class="text-xs text-gray-400">({STORE_LABELS[item.category]})</span>
											{#if item.runs.length > 1}<span class="text-xs text-gray-400"
													>· {item.runs.length} Einkäufe</span
												>{/if}
											<select
												class="ml-auto rounded-lg border-gray-200 py-0.5 text-xs text-gray-600"
												aria-label="Liste für {item.name}"
												value={listOf(assignments, item.name) ?? ''}
												onchange={(e) => setList(item.name, e.currentTarget.value || null)}
											>
												<option value="">Einkaufsliste</option>
												{#each listOptions as o (o.id)}<option value={o.id}>{o.label}</option
													>{/each}
											</select>
										</li>
									{/each}
								</ul>
							{/if}
						</section>
					{/each}
				</div>
			{/if}

			<div class="mt-6 flex justify-end">
				<a
					href={resolve('/dossier')}
					class="inline-flex items-center rounded-lg bg-ec-primary px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-ec-primary-dark"
					>Küchendossier drucken →</a
				>
			</div>
		{/if}
	{/if}
</div>
