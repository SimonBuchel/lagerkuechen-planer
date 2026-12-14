<script lang="ts">
	import { resolve } from '$app/paths';
	import { tr } from '$lib/i18n/locale.svelte';

	let { data } = $props();

	const steps = [
		{ n: '1', icon: '📄', key: 'step1' },
		{ n: '2', icon: '🍽️', key: 'step2' },
		{ n: '3', icon: '🛒', key: 'step3' }
	] as const;

	const features = [
		{
			icon: '🧠',
			title: 'Programm-schlau',
			text: 'Wander-, Bau- und Besuchstage steuern die Menüwahl automatisch.'
		},
		{
			icon: '🥗',
			title: 'Vegi immer dabei',
			text: 'Für jede:n Vegetarier:in und Veganer:in wird die Portion mitgerechnet.'
		},
		{
			icon: '⚠️',
			title: 'Allergien sicher',
			text: 'Nur Pseudonyme, kontrollierte Allergenliste, Anaphylaxie-Warnung.'
		},
		{
			icon: '📊',
			title: 'Budget im Blick',
			text: 'Kosten pro Person und Tag – live gegen dein Ziel gerechnet.'
		}
	] as const;
</script>

<svelte:head>
	<title>Lagerküchen-Planer</title>
	<meta
		name="description"
		content="Menüplan, Mengen und Einkaufsliste für Jugend-, Schul- und Sportlager – passend zum eCamp-Programm."
	/>
</svelte:head>

<!-- Hero -->
<section class="mx-auto max-w-4xl px-4">
	<div class="ec-card px-4 py-14 text-center">
		<span
			class="inline-flex items-center gap-1.5 rounded-full bg-ec-surface-light px-3 py-1 text-xs font-medium text-black/60"
		>
			🍲 Vom eCamp-Programm zur fertigen Einkaufsliste
		</span>
		<h1 class="mt-5 text-4xl font-semibold tracking-tight sm:text-5xl">Lagerküchen-Planer</h1>
		<p class="mx-auto mt-4 max-w-2xl text-lg text-black/60">{tr('landing.subtitle')}</p>
		<div class="mt-8 flex flex-wrap justify-center gap-3">
			{#if data.gated}
				<a href={resolve('/login')} class="ec-btn ec-btn--primary px-6 py-3 text-base">
					Anmelden und loslegen
				</a>
			{:else}
				<a href={resolve('/import')} class="ec-btn ec-btn--primary px-6 py-3 text-base">
					{tr('landing.cta')}
				</a>
				<a href={resolve('/lager')} class="ec-btn ec-btn--outlined px-6 py-3 text-base">
					Ohne Import starten
				</a>
			{/if}
		</div>
		{#if data.gated}
			<p class="mt-4 text-sm text-black/60">Anmeldung per Login-Link – kein Passwort nötig.</p>
		{/if}
	</div>
</section>

<main class="mx-auto max-w-5xl px-4 py-8">
	<!-- Steps -->
	<div class="grid gap-6 sm:grid-cols-3">
		{#each steps as s (s.n)}
			<div class="ec-card p-6">
				<div class="flex items-center gap-3">
					<span
						class="flex h-9 w-9 items-center justify-center rounded-full bg-ec-primary/10 text-lg"
						>{s.icon}</span
					>
					<span class="text-xs font-bold text-ec-primary">Schritt {s.n}</span>
				</div>
				<h2 class="mt-3 font-semibold text-gray-900">{tr(`landing.${s.key}.title`)}</h2>
				<p class="mt-1 text-sm text-gray-600">{tr(`landing.${s.key}.text`)}</p>
			</div>
		{/each}
	</div>

	<!-- Why -->
	<h2 class="mt-16 text-center text-xl font-semibold text-white">Nicht einfach ein Menüplan</h2>
	<p class="mx-auto mt-2 max-w-2xl text-center text-sm text-white/75">
		Der Planer denkt mit – Saison, Lagerart, Ernährung, Allergien und Programm fliessen automatisch
		ein.
	</p>
	<div class="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
		{#each features as f (f.title)}
			<div class="ec-card p-5">
				<div class="text-2xl">{f.icon}</div>
				<h3 class="mt-2 font-semibold text-gray-900">{f.title}</h3>
				<p class="mt-1 text-sm text-gray-600">{f.text}</p>
			</div>
		{/each}
	</div>

	<div class="mt-14 flex justify-center">
		<a href={resolve('/import')} class="ec-btn ec-btn--primary px-6 py-3 text-base">
			Jetzt Lager planen →
		</a>
	</div>
</main>
