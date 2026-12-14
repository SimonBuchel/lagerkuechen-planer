<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import AuthCard from '$lib/components/AuthCard.svelte';
	import GoogleButton from '$lib/components/GoogleButton.svelte';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let email = $state(untrack(() => (form && 'email' in form ? String(form.email ?? '') : '')));
	let password = $state('');
	let repeat = $state('');
	let busy = $state(false);

	/**
	 * Shown while typing rather than only after submitting: being told the
	 * rule on the way in beats being told it after the form clears.
	 */
	const mismatch = $derived(repeat.length > 0 && password !== repeat);
	const tooShort = $derived(password.length > 0 && password.length < data.minPasswordLength);

	function submitting() {
		busy = true;
		return async ({ update }: { update: () => Promise<void> }) => {
			await update();
			busy = false;
			password = '';
			repeat = '';
		};
	}
</script>

<svelte:head>
	<title>Konto erstellen · Lagerküchen-Planer</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<AuthCard title="Konto erstellen">
	{#if form?.error}
		<p class="notice notice--error" role="alert">{form.error}</p>
	{/if}
	{#if !data.ready}
		<p class="notice notice--error">
			Auf diesem Server ist die Registrierung noch nicht bereit — es fehlt die Datenbank.
		</p>
	{/if}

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

		<label class="ec-field">
			<span class="ec-label">Passwort <abbr title="Pflichtfeld">*</abbr></span>
			<input
				type="password"
				name="passwort"
				bind:value={password}
				autocomplete="new-password"
				minlength={data.minPasswordLength}
				required
				disabled={busy}
			/>
		</label>
		<p class="hint" class:hint--bad={tooShort}>
			Mindestens {data.minPasswordLength} Zeichen. Ein Satz, den nur du schreiben würdest, ist sicherer
			und leichter zu merken als etwas Kurzes mit Sonderzeichen.
		</p>

		<label class="ec-field">
			<span class="ec-label">Passwort wiederholen <abbr title="Pflichtfeld">*</abbr></span>
			<input
				type="password"
				name="passwort2"
				bind:value={repeat}
				autocomplete="new-password"
				required
				disabled={busy}
				aria-invalid={mismatch}
			/>
		</label>
		{#if mismatch}
			<p class="hint hint--bad">Die beiden Passwörter stimmen noch nicht überein.</p>
		{/if}

		<button
			type="submit"
			class="ec-btn ec-btn--primary ec-btn--block"
			disabled={busy || mismatch || tooShort || !email || !password}
		>
			{busy ? 'Einen Moment…' : 'Konto erstellen'}
		</button>
	</form>

	<p class="terms">
		Mit dem Erstellen eines Kontos akzeptierst du die
		<a href={resolve('/agb')}>Nutzungsbedingungen</a>
		und die <a href={resolve('/datenschutz')}>Datenschutzerklärung</a>.
	</p>

	{#if data.googleConfigured}
		<div class="separator"><span>oder mit</span></div>
		<GoogleButton {email} />
	{/if}

	<p class="switch">
		Schon ein Konto?
		<a href={resolve('/login')}>Anmelden</a>
	</p>
</AuthCard>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.hint--bad {
		color: #b91c1c;
	}

	.separator {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		margin: 1.5rem 0 1rem;
		font-size: 0.8125rem;
		color: #6b7280;
	}

	.separator::before,
	.separator::after {
		content: '';
		flex: 1;
		height: 1px;
		background: #e5e7eb;
	}

	.terms {
		margin: 0.75rem 0 0;
		font-size: 0.75rem;
		line-height: 1.5;
		text-align: center;
		color: #6b7280;
	}

	.switch {
		margin: 1.5rem 0 0;
		font-size: 0.875rem;
		text-align: center;
		color: #4b5563;
	}
</style>
