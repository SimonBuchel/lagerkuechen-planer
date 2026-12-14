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
	import {
		readCampIdentity,
		readPlan,
		readProgram,
		savePlan,
		saveProgram
	} from '$lib/storage/persist';
	import {
		retryAutosave,
		saveState,
		startAutosave,
		syncOpenCamp
	} from '$lib/client/autosave.svelte';
	import { loadCustomRecipes } from '$lib/recipes/storage';
	import { LOCALES } from '$lib/i18n';
	import { locale, setLocale, tr } from '$lib/i18n/locale.svelte';

	let { children, data } = $props();

	// Persist the whole camp across reloads. The context always survived; the
	// programme and the plan did not, so a refresh emptied every page and the
	// PDF had to be imported again.
	const CONTEXT_KEY = 'camp-context';
	let hydrated = $state(false);

	/**
	 * Saving to the server is only on once the browser's copy and the
	 * server's have been reconciled — otherwise the first thing the autosave
	 * would do is push a stale local camp over a newer stored one.
	 */
	let reconciled = $state(false);

	const canSave = $derived(Boolean(data.email) && data.databaseConfigured);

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
		if (!session.campName) {
			const identity = readCampIdentity();
			session.campId = identity.id;
			session.campName = identity.name;
			session.campPlace = identity.place;
		}

		hydrated = true;

		// Fetch the server's copy of the open camp before the autosave starts
		// writing. If it cannot be fetched — offline, or signed out — the
		// browser's copy simply stays, and the next change pushes it up.
		const open = session.campId;
		if (open && canSave) {
			void syncOpenCamp(open).finally(() => (reconciled = true));
		} else {
			reconciled = true;
		}
	});

	// Called during init, not from an effect: the watcher sets up its own
	// effects, and nesting them under one that re-runs would tear them down
	// and lose the pending write with them.
	startAutosave(() => hydrated && reconciled && canSave);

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
		{ href: '/kalender', key: 'nav.menu' },
		{ href: '/einkauf', key: 'nav.einkauf' },
		{ href: '/dossier', key: 'nav.dossier' },
		{ href: '/import', key: 'nav.import' },
		{ href: '/admin', key: 'nav.admin' }
	] as const;

	/**
	 * eCamp labels every tab with an icon. Emoji rather than an icon font:
	 * the app ships no icon set, and a font would be another request and
	 * another thing the content-security policy has to allow.
	 */
	const NAV_ICONS: Record<string, string> = {
		'/import': '📥',
		'/menu': '🏕️',
		'/kalender': '📅',
		'/einkauf': '🛒',
		'/dossier': '📖',
		'/admin': '⚙️'
	};

	/** The routes that are inside a camp, as opposed to around it. */
	const CAMP_ROUTES = ['/admin', '/menu', '/kalender', '/einkauf', '/dossier', '/import'];

	/**
	 * The camp's own tab is current on the menu list and on a single meal.
	 *
	 * A meal is a page of the menu, not a section of its own, so the tab it
	 * came from stays marked while it is open — the same way eCamp keeps the
	 * camp tab lit while an activity is open.
	 */
	const onCampTab = $derived(page.url.pathname.startsWith('/menu'));

	/**
	 * Whether to show the camp's section tabs.
	 *
	 * Two conditions, not one. A camp has to be open — the tabs have nothing
	 * to act on otherwise, which is why they used to sit greyed out on every
	 * page. And the current page has to be part of a camp: a camp left open
	 * in this browser should not put five camp tabs on the sign-in page or on
	 * the privacy policy.
	 */
	const inCamp = $derived(
		session.program !== null && CAMP_ROUTES.some((r) => page.url.pathname.startsWith(r))
	);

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
				href={data.email ? resolve('/meine-lager') : resolve('/login')}
				class="flex shrink-0 items-center gap-2 px-4 text-[15px] font-semibold hover:bg-white/10"
			>
				<span aria-hidden="true">🍲</span>
				<span class="hidden sm:inline">Lagerküche</span>
			</a>

			{#if inCamp}
				<!-- The open camp, named, as eCamp names the camp you are in. -->
				<a
					href={resolve('/menu')}
					aria-current={onCampTab ? 'page' : undefined}
					class="flex max-w-[14rem] shrink-0 items-center gap-1.5 px-3 text-sm whitespace-nowrap
						{onCampTab ? 'bg-white/15 font-medium' : 'hover:bg-white/10'}"
				>
					<span aria-hidden="true" class="text-base">🏕️</span>
					<span class="truncate">{session.campName ?? tr('nav.lager')}</span>
				</a>

				{#each links as l (l.href)}
					<a
						href={resolve(l.href)}
						aria-current={page.url.pathname === l.href ? 'page' : undefined}
						class="flex shrink-0 items-center gap-1.5 px-3 text-sm whitespace-nowrap transition-colors
							{page.url.pathname === l.href ? 'bg-white/15 font-medium' : 'hover:bg-white/10'}"
					>
						<span aria-hidden="true" class="text-base">{NAV_ICONS[l.href]}</span>
						<span class="hidden md:inline">{tr(l.key)}</span>
					</a>
				{/each}

				<!-- Saving happens by itself now, so the only thing worth a
				     pixel is when it has not happened: a quiet word while a
				     write is out, a red one that can be retried when it fails. -->
				{#if saveState.status === 'error'}
					<button
						type="button"
						onclick={retryAutosave}
						class="shrink-0 rounded px-2 py-1 text-xs font-medium text-ec-warning hover:bg-white/10"
						title={saveState.error ?? ''}
					>
						Nicht gespeichert · nochmals
					</button>
				{:else if saveState.status === 'saving' || saveState.status === 'pending'}
					<span class="shrink-0 px-2 text-xs text-white/60">Speichert …</span>
				{:else if saveState.status === 'local'}
					<span class="shrink-0 px-2 text-xs text-white/60" title="Nur in diesem Browser">
						Lokal
					</span>
				{/if}
			{/if}

			<span class="flex-1"></span>

			<!-- Every app link is hidden while signed out. The gate in
			     hooks.server.ts would bounce them to /login anyway, and a bar
			     full of links that all go to the same sign-in page is worse
			     than a bar with none. -->
			{#if data.email}
				<a
					href={resolve('/rezepte')}
					aria-current={page.url.pathname === '/rezepte' ? 'page' : undefined}
					class="hidden shrink-0 items-center px-3 text-sm sm:flex
						{page.url.pathname === '/rezepte' ? 'bg-white/15 font-medium' : 'hover:bg-white/10'}"
					>{tr('nav.rezepte')}</a
				>
			{/if}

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

			{#if data.email}
				<a
					href={resolve('/konto')}
					aria-current={page.url.pathname === '/konto' ? 'page' : undefined}
					class="flex shrink-0 items-center gap-2 px-3 hover:bg-white/10"
					title={tr('nav.konto')}
				>
					<span class="ec-avatar">{avatar}</span>
					<span class="hidden text-sm lg:inline">{tr('nav.konto')}</span>
				</a>
			{:else if data.authConfigured && page.url.pathname !== '/login'}
				<a
					href={resolve('/login')}
					class="flex shrink-0 items-center px-3 text-sm hover:bg-white/10"
				>
					Anmelden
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
