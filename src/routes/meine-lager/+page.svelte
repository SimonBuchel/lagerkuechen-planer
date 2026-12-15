<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { refreshMembers, restore } from '$lib/client/camp-sync';
	import { loadCamp } from '$lib/client/camps';
	import type { CampSummary } from '$lib/client/camps';

	let { data } = $props();

	const camps: CampSummary[] = $derived(data.camps);
	let busy = $state<string | null>(null);
	let error = $state<string | null>(null);

	/** Today, in local time: a camp that ended yesterday is already past. */
	const todayIso = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000)
		.toISOString()
		.slice(0, 10);

	// eCamp splits the list the same way, and for the same reason: after a few
	// years the camps that are over outnumber the one being planned.
	const current = $derived(camps.filter((camp) => camp.endDate >= todayIso));
	const past = $derived(camps.filter((camp) => camp.endDate < todayIso));
	let showPast = $state(false);

	function formatDate(iso: string): string {
		const [y, m, d] = iso.split('-');
		return `${d}.${m}.${y}`;
	}

	/** "11.–25.07.2026" when the month matches, else both dates in full. */
	function formatSpan(start: string, end: string): string {
		if (start === end) return formatDate(start);
		const sameMonth = start.slice(0, 7) === end.slice(0, 7);
		return sameMonth
			? `${start.slice(8)}.–${formatDate(end)}`
			: `${formatDate(start)} – ${formatDate(end)}`;
	}

	/**
	 * Opens a camp.
	 *
	 * The whole row does this, the way eCamp's does. Renaming and deleting
	 * are not here at all: they belong to the camp, and a list whose every
	 * line carries three buttons is a list nobody reads.
	 */
	async function open(camp: CampSummary) {
		busy = camp.id;
		error = null;
		const result = await loadCamp(camp.id);
		busy = null;
		if (!result.ok) {
			error = result.error;
			return;
		}
		// Members first: restore drops a meal's responsible person when they
		// are not on the camp, and before this call nobody is.
		await refreshMembers(camp.id);
		restore(result.value.camp.state, { id: camp.id, name: camp.name, place: camp.place });
		await goto(resolve('/menu'));
	}
</script>

<svelte:head><title>Meine Lager – Lagerküchen-Planer</title></svelte:head>

<div class="mx-auto max-w-3xl px-4">
	{#if !data.databaseConfigured}
		<div class="ec-card mt-6 p-5">
			<h2 class="font-semibold">Dieses Deployment speichert noch keine Lager</h2>
			<p class="mt-2 text-sm text-black/60">
				Die Anmeldung funktioniert, aber es ist keine Datenbank hinterlegt (<code>DATABASE_URL</code
				>). Dein Lager bleibt so lange im Browser – das reicht zum Planen, geht aber verloren, wenn
				du den Browserspeicher leerst oder das Gerät wechselst.
			</p>
		</div>
	{/if}

	{#if error}
		<div class="ec-card mt-6 p-4 text-sm text-ec-error" role="status">{error}</div>
	{/if}

	<!--
		One row, used for both lists. A snippet rather than a component: it
		closes over `open`, and a component would mean passing a callback to
		render what is one list in two sections.
	-->
	{#snippet campRow(camp: CampSummary)}
		<button
			type="button"
			class="ec-row w-full text-left hover:bg-black/[0.03] disabled:opacity-60"
			disabled={busy === camp.id}
			onclick={() => open(camp)}
		>
			<span class="min-w-0 flex-1">
				<span class="ec-row__title">{camp.name}</span>
				{#if camp.purgedAt}
					<span class="ec-row__sub text-ec-warning">Personendaten nach 90 Tagen entfernt</span>
				{/if}
			</span>
			<span class="shrink-0 pl-3 text-right">
				<span class="block text-sm text-black/70">{formatSpan(camp.startDate, camp.endDate)}</span>
				{#if camp.place}
					<span class="block text-xs text-black/50">{camp.place}</span>
				{/if}
			</span>
		</button>
	{/snippet}

	<div class="ec-card mt-6">
		<h1 class="px-4 py-3 text-lg font-semibold">Meine Lager</h1>
		<div class="ec-divider"></div>

		{#if current.length === 0}
			<p class="px-4 py-6 text-center text-sm text-black/60">
				{past.length > 0 ? 'Kein laufendes Lager.' : 'Noch kein Lager.'}
			</p>
		{:else}
			{#each current as camp, i (camp.id)}
				{#if i > 0}<div class="ec-divider"></div>{/if}
				{@render campRow(camp)}
			{/each}
		{/if}

		<div class="ec-divider"></div>
		<div class="flex justify-end px-4 py-3">
			<a href={resolve('/import')} class="ec-btn ec-btn--success">
				<span aria-hidden="true">+</span> Lager erstellen
			</a>
		</div>

		<!-- Only when there are any. An empty "Alte Lager" is a drawer that
		     promises something and opens onto nothing. -->
		{#if past.length > 0}
			<div class="ec-divider"></div>
			<button
				type="button"
				class="flex w-full items-center justify-between px-4 py-3 text-left font-semibold hover:bg-black/5"
				aria-expanded={showPast}
				onclick={() => (showPast = !showPast)}
			>
				<span>Alte Lager <span class="font-normal text-black/60">({past.length})</span></span>
				<svg
					width="20"
					height="20"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="1.8"
					stroke-linecap="round"
					stroke-linejoin="round"
					aria-hidden="true"
					class="text-black/40 transition-transform duration-150 {showPast ? 'rotate-180' : ''}"
				>
					<path d="m7 10 5 5 5-5" />
				</svg>
			</button>
			{#if showPast}
				{#each past as camp (camp.id)}
					<div class="ec-divider"></div>
					{@render campRow(camp)}
				{/each}
			{/if}
		{/if}
	</div>

	<p class="mt-4 text-xs text-white/60">
		Jede Änderung wird automatisch gespeichert — Programm, Rahmen und Menüplan. Allergieangaben sind
		pseudonymisiert und werden 90 Tage nach Lagerende automatisch entfernt. Umbenennen und Löschen
		findest du im Lager selbst, unter «Admin».
	</p>
</div>
