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
		restore(result.value.camp.state);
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
		{#if hasPlan && data.databaseConfigured}
			<button class="ec-btn ec-btn--success" onclick={openSave}>+ Aktuelles Lager speichern</button>
		{/if}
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

	<div class="ec-card mt-6">
		{#if camps.length === 0}
			<div class="p-8 text-center">
				<p class="text-black/60">Noch kein Lager gespeichert.</p>
				<a href={resolve('/import')} class="ec-btn ec-btn--primary mt-4 inline-flex"
					>Programm importieren</a
				>
			</div>
		{:else}
			{#each camps as camp, i (camp.id)}
				{#if i > 0}<div class="ec-divider"></div>{/if}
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
							onclick={() => open(camp)}>Öffnen</button
						>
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
			{/each}
		{/if}
	</div>

	<p class="mt-4 text-xs text-white/60">
		Gespeichert werden Programm, Rahmen und Menüplan. Allergieangaben sind pseudonymisiert und
		werden 90 Tage nach Lagerende automatisch entfernt.
	</p>
</div>
