<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import AuthCard from '$lib/components/AuthCard.svelte';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let email = $state('');
	let busy = $state(false);

	const sent = $derived(form !== null && 'sent' in form && form.sent === true);
	const delivered = $derived(form !== null && 'delivered' in form && form.delivered === true);

	function submitting() {
		busy = true;
		return async ({ update }: { update: () => Promise<void> }) => {
			await update();
			busy = false;
		};
	}
</script>

<svelte:head>
	<title>Passwort vergessen · Lagerküchen-Planer</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<AuthCard title="Passwort vergessen">
	{#if form?.error}
		<p class="notice notice--error" role="alert">{form.error}</p>
	{/if}

	{#if sent}
		<p class="notice notice--ok" role="status">
			<!-- The same sentence whether or not the account exists. "We sent you
			     a link" would confirm the address, which turns this form into a
			     way to test addresses. -->
			Wenn es zu dieser Adresse ein Konto gibt, ist der Link unterwegs. Er gilt eine Stunde.
			{#if !delivered}
				<br />
				<small
					>Mailversand ist auf diesem Server nicht eingerichtet — der Link steht im Server-Log.</small
				>
			{/if}
		</p>
		<p class="switch"><a href={resolve('/login')}>Zurück zur Anmeldung</a></p>
	{:else}
		{#if !data.ready}
			<p class="notice notice--error">
				Auf diesem Server ist das noch nicht bereit — es fehlt die Datenbank.
			</p>
		{/if}
		<p class="hint">
			Gib deine Adresse ein. Du bekommst einen Link, mit dem du ein neues Passwort setzen kannst.
		</p>
		<form method="POST" use:enhance={submitting}>
			<label class="ec-field">
				<span class="ec-label">E-Mail <abbr title="Pflichtfeld">*</abbr></span>
				<input
					type="email"
					name="email"
					bind:value={email}
					placeholder="du@verein.ch"
					autocomplete="username"
					required
					disabled={busy}
				/>
			</label>
			<button type="submit" class="ec-btn ec-btn--primary ec-btn--block" disabled={busy || !email}>
				{busy ? 'Einen Moment…' : 'Link schicken'}
			</button>
		</form>
		<p class="switch"><a href={resolve('/login')}>Zurück zur Anmeldung</a></p>
	{/if}
</AuthCard>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		margin-top: 1rem;
	}

	.switch {
		margin: 1.5rem 0 0;
		font-size: 0.875rem;
		text-align: center;
		color: #4b5563;
	}
</style>
