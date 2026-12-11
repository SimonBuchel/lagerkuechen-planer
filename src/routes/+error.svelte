<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';

	/**
	 * Shown whenever a load function or a page throws, and for 404s.
	 *
	 * The camp data lives in the browser, so an error here never means the work
	 * is lost — saying so is the most useful thing this page can do.
	 */
	const status = $derived(page.status);
	const isNotFound = $derived(status === 404);
	const message = $derived(page.error?.message ?? 'Unbekannter Fehler');
</script>

<svelte:head><title>{status} – Lagerküchen-Planer</title></svelte:head>

<div class="mx-auto max-w-xl px-4 py-16 text-center">
	<p class="text-6xl font-bold text-gray-200">{status}</p>

	<h1 class="mt-4 text-2xl font-bold text-gray-900">
		{#if isNotFound}
			Diese Seite gibt es nicht
		{:else}
			Da ist etwas schiefgelaufen
		{/if}
	</h1>

	<p class="mt-2 text-gray-600">
		{#if isNotFound}
			Der Link stimmt nicht oder die Seite wurde verschoben.
		{:else}
			Deine Lagerdaten sind nicht verloren – sie liegen in diesem Browser. Lade die Seite neu oder
			geh einen Schritt zurück.
		{/if}
	</p>

	{#if !isNotFound}
		<p class="mt-4 rounded-lg bg-gray-50 px-3 py-2 font-mono text-xs break-words text-gray-500">
			{message}
		</p>
	{/if}

	<div class="mt-8 flex flex-wrap justify-center gap-3">
		<a
			href={resolve('/')}
			class="rounded-lg bg-ec-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-ec-primary-dark"
			>Zur Startseite</a
		>
		<a
			href={resolve('/menu')}
			class="rounded-lg bg-gray-100 px-5 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-200"
			>Zum Menüplan</a
		>
	</div>
</div>
