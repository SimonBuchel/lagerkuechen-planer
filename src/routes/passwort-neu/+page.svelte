<script lang="ts">
	import { enhance } from '$app/forms';
	import AuthCard from '$lib/components/AuthCard.svelte';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let password = $state('');
	let repeat = $state('');
	let busy = $state(false);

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
	<title>Neues Passwort · Lagerküchen-Planer</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<AuthCard title="Neues Passwort">
	{#if form?.error}
		<p class="notice notice--error" role="alert">{form.error}</p>
	{/if}

	<p class="hint">Für <strong>{data.email}</strong></p>

	<form method="POST" use:enhance={submitting}>
		<input type="hidden" name="token" value={data.token} />
		<!-- Hidden, but present: a password manager needs the address to know
		     which entry it is updating. -->
		<input type="hidden" name="email" value={data.email} autocomplete="username" />

		<label class="ec-field">
			<span class="ec-label">Neues Passwort <abbr title="Pflichtfeld">*</abbr></span>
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
			Mindestens {data.minPasswordLength} Zeichen.
		</p>

		<label class="ec-field">
			<span class="ec-label">Wiederholen <abbr title="Pflichtfeld">*</abbr></span>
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
			disabled={busy || mismatch || tooShort || !password}
		>
			{busy ? 'Einen Moment…' : 'Passwort speichern'}
		</button>
	</form>
</AuthCard>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		margin-top: 1rem;
	}

	.hint--bad {
		color: #b91c1c;
	}
</style>
