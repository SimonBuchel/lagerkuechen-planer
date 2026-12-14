<script lang="ts">
	/**
	 * The frame every sign-in page shares: one centred card on the page
	 * background, a heading, and the legal links underneath.
	 *
	 * Shared rather than repeated because four pages that drift apart look
	 * like four different products, and the sign-in flow is the one place
	 * where looking untrustworthy costs the most.
	 */
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';

	let { title, children }: { title: string; children: Snippet } = $props();
</script>

<div class="auth-page">
	<div class="auth-card ec-card">
		<h1>{title}</h1>
		{@render children()}
	</div>

	<p class="legal">
		<a href={resolve('/datenschutz')}>Datenschutz</a>
		<span aria-hidden="true">·</span>
		<a href={resolve('/agb')}>AGB</a>
		<span aria-hidden="true">·</span>
		<a href={resolve('/impressum')}>Impressum</a>
	</p>
</div>

<style>
	.auth-page {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		min-height: calc(100vh - 8rem);
		padding: 2rem 1rem;
	}

	.auth-card {
		width: 100%;
		max-width: 26rem;
		padding: 2rem;
	}

	h1 {
		margin: 0 0 1.5rem;
		font-size: 1.75rem;
		font-weight: 500;
		text-align: center;
		color: #1f2937;
	}

	/* .ec-field is shared with the planning forms, where inputs sit in a grid.
	   On a single-column card they have to claim the whole width themselves. */
	.auth-card :global(input) {
		width: 100%;
		box-sizing: border-box;
	}

	.auth-card :global(.notice) {
		margin: 0 0 1rem;
		padding: 0.75rem 1rem;
		font-size: 0.875rem;
		line-height: 1.5;
		border-radius: 0.25rem;
	}

	.auth-card :global(.notice--error) {
		color: #7f1d1d;
		background: #fee2e2;
	}

	.auth-card :global(.notice--ok) {
		color: #14532d;
		background: #dcfce7;
	}

	.auth-card :global(.hint) {
		margin: 0;
		font-size: 0.8125rem;
		line-height: 1.5;
		color: #4b5563;
	}

	.legal {
		margin: 1.5rem 0 0;
		font-size: 0.8125rem;
		color: rgb(255 255 255 / 0.75);
	}

	.legal a {
		color: rgb(255 255 255 / 0.9);
	}

	.legal span {
		margin: 0 0.5rem;
	}
</style>
