<script lang="ts">
	import { resolve } from '$app/paths';
	import './layout.css';
	import favicon from '$lib/assets/favicon.svg';
	import { onMount } from 'svelte';
	import { dev } from '$app/environment';
	import { page } from '$app/state';
	import { defaultCampContext, session } from '$lib/stores/session.svelte';
	import { sanitizeCampContext } from '$lib/stores/context-schema';
	import { readUnknownJson, writeJson } from '$lib/storage/local';
	import { readPlan, readProgram, savePlan, saveProgram } from '$lib/storage/persist';
	import { loadCustomRecipes } from '$lib/recipes/storage';
	import { LOCALES } from '$lib/i18n';
	import { locale, setLocale, tr } from '$lib/i18n/locale.svelte';

	let { children, data } = $props();

	// Persist the whole camp across reloads. The context always survived; the
	// programme and the plan did not, so a refresh emptied every page and the
	// PDF had to be imported again.
	const CONTEXT_KEY = 'camp-context';
	let hydrated = $state(false);

	onMount(() => {
		// Stored data is untrusted: it may come from an older version, another tab
		// or a hand edit. Validate and clamp it rather than merging it blindly —
		// an unchecked value surfaces much later as a broken calculation.
		const stored = readUnknownJson(CONTEXT_KEY);
		Object.assign(session.context, sanitizeCampContext(stored, defaultCampContext()));

		// Only restore a camp that is not already open: a client-side
		// navigation keeps the store, and overwriting it from storage would
		// undo edits the user just made.
		if (!session.program) session.program = readProgram();
		if (!session.plan) session.plan = readPlan();

		hydrated = true;
	});

	$effect(() => {
		if (!hydrated) return;
		writeJson(CONTEXT_KEY, session.context);
	});

	$effect(() => {
		if (!hydrated) return;
		saveProgram(session.program);
	});

	$effect(() => {
		if (!hydrated) return;
		savePlan(session.plan);
	});

	// Register the offline service worker in production only (Kapitel 7: PWA).
	$effect(() => {
		if (!dev && 'serviceWorker' in navigator) {
			navigator.serviceWorker.register('/service-worker.js').catch(() => {});
		}
	});

	// Hydrate the user's recipe library into the registry (Phase 6).
	$effect(() => {
		loadCustomRecipes();
	});

	/**
	 * The main navigation. `as const` keeps the paths as literal types, so
	 * `resolve()` type-checks them against the real routes — a typo in a link
	 * becomes a build error instead of a 404.
	 */
	const links = [
		{ href: '/import', key: 'nav.import' },
		{ href: '/lager', key: 'nav.lager' },
		{ href: '/menu', key: 'nav.menu' },
		{ href: '/einkauf', key: 'nav.einkauf' },
		{ href: '/dossier', key: 'nav.dossier' }
	] as const;

	/**
	 * eCamp labels every tab with an icon. Emoji rather than an icon font:
	 * the app ships no icon set, and a font would be another request and
	 * another thing the content-security policy has to allow.
	 */
	const NAV_ICONS: Record<string, string> = {
		'/import': '📥',
		'/lager': '🏕️',
		'/menu': '📅',
		'/einkauf': '🛒',
		'/dossier': '📖'
	};

	const hasProgram = $derived(session.program !== null);

	/** Initials for the avatar: from the signed-in address, else the app's own. */
	const avatar = $derived(data.email ? (data.email.slice(0, 2).toUpperCase() ?? 'LK') : 'LK');
</script>

<svelte:head><link rel="icon" href={favicon} /></svelte:head>

<div class="flex min-h-screen flex-col">
	<!--
		The top bar follows eCamp's: a dark blue-grey strip, the product mark on
		the left, the sections as tabs that fill the bar's full height, and the
		account on the right. A leader moving between the two tools should not
		have to re-orient.
	-->
	<header class="bg-ec-navbar text-white">
		<nav class="mx-auto flex h-14 max-w-[1400px] items-stretch px-0">
			<a
				href={resolve('/')}
				class="flex shrink-0 items-center gap-2 px-4 text-[15px] font-semibold hover:bg-white/10"
			>
				<span aria-hidden="true">🍲</span>
				<span class="hidden sm:inline">Lagerküche</span>
			</a>

			{#each links as l (l.href)}
				{@const blocked = !hasProgram && l.href !== '/import'}
				<a
					href={resolve(l.href)}
					aria-disabled={blocked}
					aria-current={page.url.pathname === l.href ? 'page' : undefined}
					title={blocked ? 'Zuerst ein Programm importieren' : undefined}
					class="flex shrink-0 items-center gap-1.5 px-3 text-sm whitespace-nowrap transition-colors
						{page.url.pathname === l.href ? 'bg-white/15 font-medium' : 'hover:bg-white/10'}
						{blocked ? 'pointer-events-none opacity-35' : ''}"
				>
					<span aria-hidden="true" class="text-base">{NAV_ICONS[l.href]}</span>
					<span class="hidden md:inline">{tr(l.key)}</span>
				</a>
			{/each}

			<span class="flex-1"></span>

			<a
				href={resolve('/rezepte')}
				aria-current={page.url.pathname === '/rezepte' ? 'page' : undefined}
				class="hidden shrink-0 items-center px-3 text-sm sm:flex
					{page.url.pathname === '/rezepte' ? 'bg-white/15 font-medium' : 'hover:bg-white/10'}"
				>{tr('nav.rezepte')}</a
			>

			<span class="flex items-center gap-0.5 px-2">
				{#each LOCALES as l (l.code)}
					<button
						onclick={() => setLocale(l.code)}
						aria-pressed={locale.current === l.code}
						class="rounded px-1.5 py-0.5 text-xs font-semibold
							{locale.current === l.code ? 'bg-white/20 text-white' : 'text-white/55 hover:bg-white/10'}"
						>{l.label}</button
					>
				{/each}
			</span>

			{#if data.email}
				<a
					href={resolve('/meine-lager')}
					aria-current={page.url.pathname === '/meine-lager' ? 'page' : undefined}
					class="hidden shrink-0 items-center px-3 text-sm hover:bg-white/10 sm:flex
						{page.url.pathname === '/meine-lager' ? 'bg-white/15' : ''}"
				>
					Meine Lager
				</a>
			{/if}

			{#if data.authConfigured}
				<a
					href={resolve('/konto')}
					aria-current={page.url.pathname === '/konto' ? 'page' : undefined}
					class="flex shrink-0 items-center gap-2 px-3 hover:bg-white/10"
					title={tr('nav.konto')}
				>
					<span class="ec-avatar">{avatar}</span>
					<span class="hidden text-sm lg:inline">{tr('nav.konto')}</span>
				</a>
			{/if}
		</nav>
	</header>

	<main class="flex-1 py-6">{@render children()}</main>

	<footer class="mt-auto">
		<div
			class="mx-auto flex max-w-[1400px] flex-wrap items-center gap-4 px-4 py-4 text-xs text-white/70"
		>
			<span>© Lagerküchen-Planer</span>
			<a href={resolve('/datenschutz')} class="hover:text-white hover:underline"
				>{tr('footer.privacy')}</a
			>
			<a href={resolve('/impressum')} class="hover:text-white hover:underline"
				>{tr('footer.imprint')}</a
			>
			<a href={resolve('/agb')} class="hover:text-white hover:underline">{tr('footer.terms')}</a>
		</div>
	</footer>
</div>
