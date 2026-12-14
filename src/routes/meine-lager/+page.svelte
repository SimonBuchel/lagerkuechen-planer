<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { session } from '$lib/stores/session.svelte';
	import { restore, snapshot } from '$lib/client/camp-sync';
	import { createCamp, deleteCamp, loadCamp, updateCamp } from '$lib/client/camps';
	import type { CampSummary } from '$lib/client/camps';

	let { data } = $props();

	// A writable derived: assignments show a save or a delete immediately,
	// without a round trip, and the server’s list takes over again whenever
	// it sends a new one.
	let camps: CampSummary[] = $derived(data.camps);
	let busy = $state<string | null>(null);
	let message = $state<{ kind: 'ok' | 'error'; text: string } | null>(null);

	/** The name offered when saving: the camp's eCamp id, else something neutral. */
	let draftName = $state('');
	let draftPlace = $state('');
	let showSave = $state(false);

	const hasPlan = $derived(session.program !== null || session.plan !== null);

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

	function initials(name: string): string {
		return name
			.split(/\s+/)
			.filter(Boolean)
			.slice(0, 2)
			.map((word) => word[0]?.toUpperCase() ?? '')
			.join('');
	}

	function openSave() {
		draftName = draftName || 'Lager';
		showSave = true;
		message = null;
	}

	async function saveAsNew() {
		if (!draftName.trim()) {
			message = { kind: 'error', text: 'Bitte einen Namen eingeben.' };
			return;
		}
		busy = 'new';
		const result = await createCamp(snapshot(draftName.trim(), draftPlace.trim() || null));
		busy = null;
		if (!result.ok) {
			message = { kind: 'error', text: result.error };
			return;
		}
		camps = [result.value.camp, ...camps];
		showSave = false;
		draftPlace = '';
		message = { kind: 'ok', text: `«${result.value.camp.name}» gespeichert.` };
	}

	async function overwrite(camp: CampSummary) {
		busy = camp.id;
		const result = await updateCamp(camp.id, snapshot(camp.name, camp.place));
		busy = null;
		if (!result.ok) {
			message = { kind: 'error', text: result.error };
			return;
		}
		camps = camps.map((c) => (c.id === camp.id ? result.value.camp : c));
		message = { kind: 'ok', text: `«${camp.name}» aktualisiert.` };
	}

	async function open(camp: CampSummary) {
		busy = camp.id;
		const result = await loadCamp(camp.id);
		busy = null;
		if (!result.ok) {
			message = { kind: 'error', text: result.error };
			return;
		}
		restore(result.value.camp.state, { id: camp.id, name: camp.name });
		await goto(resolve('/menu'));
	}

	async function remove(camp: CampSummary) {
		const sure = confirm(
			`«${camp.name}» endgültig löschen?\n\nDas Programm, der Menüplan und die ` +
				`Allergieangaben dieses Lagers werden entfernt. Das lässt sich nicht rückgängig machen.`
		);
		if (!sure) return;
		busy = camp.id;
		const result = await deleteCamp(camp.id);
		busy = null;
		if (!result.ok) {
			message = { kind: 'error', text: result.error };
			return;
		}
		camps = camps.filter((c) => c.id !== camp.id);
		message = { kind: 'ok', text: `«${camp.name}» gelöscht.` };
	}
</script>

<svelte:head><title>Meine Lager – Lagerküchen-Planer</title></svelte:head>

<div class="mx-auto max-w-4xl px-4">
	<div class="flex flex-wrap items-end justify-between gap-3">
		<div>
			<h1 class="text-2xl font-semibold tracking-tight text-white sm:text-3xl">Meine Lager</h1>
			<p class="mt-1 text-sm text-white/75">Angemeldet als {data.email}</p>
		</div>
		<span class="flex flex-wrap gap-2">
			{#if hasPlan && data.databaseConfigured}
				<button class="ec-btn ec-btn--outlined" onclick={openSave}>
					Aktuelles Lager speichern
				</button>
			{/if}
			<a href={resolve('/import')} class="ec-btn ec-btn--success">
				<span aria-hidden="true">+</span> Lager erstellen
			</a>
		</span>
	</div>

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

	{#if message}
		<div
			class="ec-card mt-6 p-4 text-sm {message.kind === 'ok' ? 'text-ec-success' : 'text-ec-error'}"
			role="status"
		>
			{message.text}
		</div>
	{/if}

	{#if showSave}
		<div class="ec-card mt-6 p-5">
			<h2 class="font-semibold">Aktuelles Lager speichern</h2>
			<div class="mt-3 grid gap-3 sm:grid-cols-2">
				<label class="block">
					<span class="ec-label">Name</span>
					<input
						class="ec-field"
						bind:value={draftName}
						maxlength="120"
						placeholder="Sommerlager"
					/>
				</label>
				<label class="block">
					<span class="ec-label">Ort (optional)</span>
					<input class="ec-field" bind:value={draftPlace} maxlength="120" placeholder="Flims" />
				</label>
			</div>
			<div class="mt-4 flex gap-2">
				<button class="ec-btn ec-btn--success" disabled={busy === 'new'} onclick={saveAsNew}>
					{busy === 'new' ? 'Speichern …' : 'Speichern'}
				</button>
				<button class="ec-btn ec-btn--text" onclick={() => (showSave = false)}>Abbrechen</button>
			</div>
		</div>
	{/if}

	<!--
		One row, used for both lists. A snippet rather than a component: it
		closes over the handlers above, and a component would mean passing five
		callbacks to render what is one list in two sections.
	-->
	{#snippet campRow(camp: CampSummary)}
		<div class="ec-row">
			<span class="ec-avatar">{initials(camp.name)}</span>
			<span class="min-w-0 flex-1">
				<span class="ec-row__title">{camp.name}</span>
				<span class="ec-row__sub">
					{formatSpan(camp.startDate, camp.endDate)}{camp.place ? ` · ${camp.place}` : ''}
					{#if camp.purgedAt}
						· <span class="text-ec-warning">Personendaten nach 90 Tagen entfernt</span>
					{/if}
				</span>
			</span>
			<span class="flex flex-wrap gap-1">
				<button
					class="ec-btn ec-btn--primary"
					disabled={busy === camp.id}
					onclick={() => open(camp)}
				>
					Öffnen
				</button>
				{#if hasPlan}
					<button
						class="ec-btn ec-btn--outlined"
						disabled={busy === camp.id}
						onclick={() => overwrite(camp)}
						title="Den aktuellen Stand in dieses Lager speichern">Überschreiben</button
					>
				{/if}
				<button
					class="ec-btn ec-btn--text text-ec-error"
					disabled={busy === camp.id}
					onclick={() => remove(camp)}>Löschen</button
				>
			</span>
		</div>
	{/snippet}

	<div class="ec-card mt-6">
		{#if current.length === 0}
			<div class="p-8 text-center">
				<p class="text-black/60">
					{past.length > 0 ? 'Kein laufendes Lager.' : 'Noch kein Lager gespeichert.'}
				</p>
				<a href={resolve('/import')} class="ec-btn ec-btn--success mt-4 inline-flex">
					<span aria-hidden="true">+</span> Lager erstellen
				</a>
			</div>
		{:else}
			{#each current as camp, i (camp.id)}
				{#if i > 0}<div class="ec-divider"></div>{/if}
				{@render campRow(camp)}
			{/each}
		{/if}
	</div>

	{#if past.length > 0}
		<div class="ec-card mt-4">
			<button
				class="flex w-full items-center justify-between px-4 py-3 text-left font-semibold hover:bg-black/5"
				aria-expanded={showPast}
				onclick={() => (showPast = !showPast)}
			>
				<span>Alte Lager <span class="font-normal text-black/60">({past.length})</span></span>
				<span aria-hidden="true" class="text-black/60">{showPast ? '⌃' : '⌄'}</span>
			</button>
			{#if showPast}
				<div class="ec-divider"></div>
				{#each past as camp, i (camp.id)}
					{#if i > 0}<div class="ec-divider"></div>{/if}
					{@render campRow(camp)}
				{/each}
			{/if}
		</div>
	{/if}

	<p class="mt-4 text-xs text-white/60">
		Gespeichert werden Programm, Rahmen und Menüplan. Allergieangaben sind pseudonymisiert und
		werden 90 Tage nach Lagerende automatisch entfernt.
	</p>
</div>
