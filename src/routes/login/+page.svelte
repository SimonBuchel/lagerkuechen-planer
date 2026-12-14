<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import AuthCard from '$lib/components/AuthCard.svelte';
	import GoogleButton from '$lib/components/GoogleButton.svelte';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	// untrack: the initial value only, not a subscription to `form`.
	let email = $state(untrack(() => (form && 'email' in form ? String(form.email ?? '') : '')));
	let password = $state('');
	let busy = $state(false);

	const error = $derived(form?.error ?? data.error);

	const HINTS: Record<string, string> = {
		registriert: 'Konto erstellt. Melde dich jetzt an.',
		'passwort-neu': 'Passwort geändert. Melde dich mit dem neuen an.'
	};
	const hint = $derived(data.hinweis ? (HINTS[data.hinweis] ?? null) : null);

	function submitting() {
		busy = true;
		return async ({ update }: { update: () => Promise<void> }) => {
			await update();
			busy = false;
			// Never leave a password sitting in the DOM once the attempt is over.
			password = '';
		};
	}
</script>

<svelte:head>
	<title>Anmelden · Lagerküchen-Planer</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<AuthCard title="Anmelden">
	{#if hint}
		<p class="notice notice--ok" role="status">{hint}</p>
	{/if}
	{#if error}
		<p class="notice notice--error" role="alert">{error}</p>
	{/if}
	{#if !data.authConfigured}
		<p class="notice notice--error">
			Auf diesem Server ist die Anmeldung nicht eingerichtet (<code>AUTH_SECRET</code> fehlt).
		</p>
	{:else if !data.ready}
		<p class="notice notice--error">
			Auf diesem Server ist noch keine Datenbank hinterlegt (<code>DATABASE_URL</code> fehlt), darum lässt
			sich noch niemand anmelden.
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
				autocomplete="current-password"
				required
				disabled={busy}
			/>
		</label>

		<a class="forgot" href={resolve('/passwort-vergessen')}>Passwort vergessen?</a>

		<button
			type="submit"
			class="ec-btn ec-btn--primary ec-btn--block"
			disabled={busy || !email || !password}
		>
			{busy ? 'Einen Moment…' : 'Anmelden'}
		</button>
	</form>

	{#if data.googleConfigured}
		<div class="separator"><span>oder mit</span></div>
		<GoogleButton {email} />
		<p class="terms">
			Mit der Anmeldung über Google akzeptierst du die
			<a href={resolve('/agb')}>Nutzungsbedingungen</a>.
		</p>
	{/if}

	<p class="switch">
		Noch kein Konto?
		<a href={resolve('/registrieren')}>Jetzt registrieren</a>
	</p>
</AuthCard>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.forgot {
		margin-top: -0.5rem;
		font-size: 0.8125rem;
		color: #6b7280;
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
