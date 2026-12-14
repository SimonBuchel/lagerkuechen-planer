<script lang="ts">
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	let { data, form } = $props();
</script>

<svelte:head><title>Konto – Lagerküchen-Planer</title></svelte:head>

<div class="mx-auto max-w-3xl px-4">
	<div class="ec-card p-8">
		<h1 class="text-2xl font-semibold tracking-tight text-white">Konto</h1>

		{#if !data.email}
			<div class="ec-card mt-4 p-6">
				<p class="text-gray-700">Du bist nicht angemeldet.</p>
				<a
					href={resolve('/login')}
					class="mt-4 inline-flex rounded-md bg-ec-primary px-4 py-2 text-sm font-semibold text-white hover:bg-ec-primary-dark"
					>Anmelden</a
				>
			</div>
		{:else}
			<p class="mt-1 text-gray-600">Angemeldet als <strong>{data.email}</strong></p>

			<!-- Abo / Zahlung -->
			<section class="ec-card mt-6 p-5">
				<h2 class="font-semibold text-gray-900">Abo</h2>
				<p class="mt-1 text-sm text-gray-600">
					Bezahlen mit Karte oder <strong>TWINT</strong> über Stripe. Alternativ steht eine QR-Rechnung
					bereit.
				</p>
				<div class="mt-3 flex flex-wrap gap-2">
					<form method="POST" action="?/checkout" use:enhance>
						<button
							disabled={!data.paymentsConfigured}
							class="rounded-md bg-ec-success px-4 py-2 text-sm font-semibold text-white hover:brightness-95 disabled:opacity-40"
							>Abo lösen (Stripe/TWINT)</button
						>
					</form>
					<a
						href={resolve('/rechnung')}
						class="rounded-md bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-200"
						>QR-Rechnung ansehen</a
					>
				</div>
				{#if !data.paymentsConfigured}
					<p class="mt-2 text-xs text-amber-700">
						Zahlung ist in dieser Umgebung nicht konfiguriert (Stripe-Keys fehlen).
					</p>
				{/if}
				{#if form?.checkoutError}<p class="mt-2 text-xs text-red-600">{form.checkoutError}</p>{/if}
			</section>

			<!--
				Anzeigename. On a shared camp this is what the others see; without
				one they see the part of the address before the @.
			-->
			<section class="ec-card mt-6 p-5">
				<h2 class="font-semibold text-gray-900">Anzeigename</h2>
				<p class="mt-1 text-sm text-gray-600">
					Wie dich die anderen auf einem geteilten Lager sehen. <strong
						>Pfadiname oder Kürzel</strong
					> — kein bürgerlicher Name. Ohne Angabe zeigen wir den Teil deiner Adresse vor dem @.
				</p>
				<form method="POST" action="?/name" use:enhance class="mt-3 flex flex-wrap items-end gap-2">
					<label class="text-sm text-gray-600">
						Anzeigename
						<input
							name="displayName"
							class="mt-0.5 w-56 max-w-full rounded-lg border-gray-300 text-sm"
							value={data.displayName ?? ''}
							maxlength="24"
							placeholder="Chisel"
						/>
					</label>
					<button class="ec-btn ec-btn--primary">Speichern</button>
				</form>
				{#if form?.nameSaved}<p class="mt-2 text-xs text-green-700">Gespeichert.</p>{/if}
				{#if form?.nameError}<p class="mt-2 text-xs text-red-600">{form.nameError}</p>{/if}
			</section>

			<!-- Datenschutz: Export & Löschen -->
			<section class="ec-card mt-6 p-5">
				<h2 class="font-semibold text-gray-900">Meine Daten</h2>
				<p class="mt-1 text-sm text-gray-600">
					Du kannst deine Daten jederzeit exportieren oder löschen (revDSG). Personendaten werden
					zudem automatisch 90 Tage nach Lagerende gelöscht.
				</p>
				<div class="mt-3 flex flex-wrap gap-2">
					<a
						href="{resolve('/datenschutz')}#export"
						class="rounded-md bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-200"
						>Daten exportieren</a
					>
					<a
						href="{resolve('/datenschutz')}#loeschen"
						class="rounded-md bg-red-50 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-100"
						>Konto & Daten löschen</a
					>
				</div>
			</section>

			<form method="POST" action="?/logout" use:enhance class="mt-6">
				<button class="text-sm text-gray-500 hover:underline">Abmelden</button>
			</form>
		{/if}
	</div>
</div>
