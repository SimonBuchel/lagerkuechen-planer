<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<svelte:head><title>Einladung – Lagerküchen-Planer</title></svelte:head>

<div class="mx-auto max-w-xl px-4 py-12">
	{#if !data.invitation}
		<div class="ec-card p-6">
			<h1 class="text-lg font-semibold text-gray-900">Diese Einladung gilt nicht mehr</h1>
			<p class="mt-2 text-sm text-gray-600">
				Vielleicht wurde sie zurückgezogen, oder jemand hat sie schon eingelöst. Frag die Person,
				die dich eingeladen hat, nach einem neuen Link.
			</p>
			<a class="ec-btn ec-btn--text mt-4 inline-flex" href={resolve('/')}>Zur Startseite</a>
		</div>
	{:else}
		<div class="ec-card p-6">
			<h1 class="text-lg font-semibold text-gray-900">
				Einladung ins Lager «{data.invitation.campName ?? 'Lager'}»
			</h1>
			<p class="mt-2 text-sm text-gray-600">
				{#if data.invitation.invitedBy}{data.invitation.invitedBy} hat{:else}Jemand hat{/if}
				dich eingeladen, hier mitzuplanen — als
				<strong>{data.invitation.roleLabel}</strong>. {data.invitation.roleHint}
			</p>
			<p class="mt-2 text-xs text-gray-400">
				Du siehst danach das ganze Lager, inklusive der Allergie-Angaben.
			</p>

			{#if form?.error}
				<p class="mt-4 text-sm text-ec-error">{form.error}</p>
			{/if}

			{#if data.signedInAs}
				<form method="POST" use:enhance class="mt-5">
					<button class="ec-btn ec-btn--primary">Als {data.signedInAs} beitreten</button>
				</form>
				<p class="mt-2 text-xs text-gray-400">
					Du bist als {data.signedInAs} angemeldet. Mit einem anderen Konto beitreten? Dann zuerst
					<a class="underline" href={resolve('/konto')}>abmelden</a>.
				</p>
			{:else}
				<!--
					Anmelden oder registrieren — beides führt hierher zurück.

					Wer noch kein Konto hat, soll nicht erst eines suchen müssen:
					die Einladung wartet, bis er wieder da ist.
				-->
				<div class="mt-5 flex flex-wrap gap-2">
					<a class="ec-btn ec-btn--primary" href={resolve('/registrieren')}>Konto erstellen</a>
					<a class="ec-btn ec-btn--outlined" href={resolve('/login')}>Ich habe schon ein Konto</a>
				</div>
				<p class="mt-2 text-xs text-gray-400">
					Eingeladen wurde {data.invitation.email}. Du kannst dich auch mit einer anderen Adresse
					anmelden — der Link zählt, nicht die Mail.
				</p>
			{/if}
		</div>
	{/if}
</div>
