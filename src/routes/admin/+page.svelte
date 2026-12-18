<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { closeCamp, session } from '$lib/stores/session.svelte';
	import { clearStoredCamp } from '$lib/storage/persist';
	import {
		clampedIntegerInput,
		clampedInput,
		LIMITS,
		normalizeNumberField
	} from '$lib/forms/number-field';
	import { ALLERGENS, allergenLabel } from '$lib/allergens/data';
	import { DIET_HABITS, habitLabel } from '$lib/diet/habits';
	import { ROLE_LABELS } from '$lib/labels';
	import { totalHeadcount } from '$lib/quantities/scale';
	import { SEASON_LABELS, CAMP_TYPE_LABELS, type Season, type CampType } from '$lib/menu/diet';
	import type { AgeBand, Role } from '$lib/quantities/types';
	import type { Allergen, Severity } from '$lib/allergens/types';
	import type { DietHabit } from '$lib/diet/habits';
	import { SvelteSet } from 'svelte/reactivity';
	import { initialsOf, memberLabel } from '$lib/members';
	import {
		addMember,
		deleteCamp,
		removeMember,
		setMemberRole,
		withdrawInvitation
	} from '$lib/client/camps';
	import {
		CAMP_ROLES,
		ROLE_HINTS as TEAM_ROLE_HINTS,
		ROLE_LABELS as TEAM_ROLE_LABELS,
		isCampRole,
		type CampRole
	} from '$lib/camps/roles';
	import { page } from '$app/state';
	import { refreshMembers } from '$lib/client/camp-sync';

	const ROLES: Role[] = ['teilnehmende', 'leitende', 'kuechenteam', 'besuch'];
	const AGE_BANDS: AgeBand[] = ['6-10', '11-14', '15-17', '18+'];
	const SEASONS: Season[] = ['fruehling', 'sommer', 'herbst', 'winter'];
	const CAMP_TYPES: CampType[] = ['zelt', 'haus'];
	const SEVERITIES: { key: Severity; label: string; hint: string }[] = [
		{ key: 'unvertraeglichkeit', label: 'Unverträglichkeit', hint: 'unangenehm, nicht gefährlich' },
		{ key: 'allergie', label: 'Allergie', hint: 'muss gemieden werden' },
		{ key: 'anaphylaxie', label: 'Anaphylaxie', hint: 'lebensgefährlich – wird nie eingeplant' }
	];
	/** Diet forms that are convictions, not medical facts (Kapitel 4). */
	const DIET_FORMS: { key: 'vegetarisch' | 'vegan' | 'halal' | 'koscher'; label: string }[] = [
		{ key: 'vegetarisch', label: 'Vegetarisch' },
		{ key: 'vegan', label: 'Vegan' },
		{ key: 'halal', label: 'Halal' },
		{ key: 'koscher', label: 'Koscher' }
	];

	const ctx = session.context;

	/**
	 * Two roles, not five.
	 *
	 * «Leitung» may bring people in and take them out — so a camp whose
	 * owner is away still works. «Küche» plans the food. Everybody on a
	 * camp sees the allergies; a camp you would not trust somebody with is
	 * one you do not share at all.
	 */
	const TEAM_ROLES = CAMP_ROLES.map((key) => ({
		key,
		label: TEAM_ROLE_LABELS[key],
		hint: TEAM_ROLE_HINTS[key]
	}));
	let inviteRole = $state<CampRole>('kueche');

	/** Whether the signed-in account may change the team at all. */
	const mayManage = $derived.by(() => {
		const mine = session.members.find((m) => m.email === page.data.email);
		return mine ? mine.owner || mine.role === 'leitung' : session.members.length === 0;
	});

	async function changeRole(memberId: string, raw: string) {
		if (!session.campId || !isCampRole(raw)) return;
		memberBusy = memberId;
		memberError = null;
		const res = await setMemberRole(session.campId, memberId, raw);
		if (res.ok) {
			session.members = session.members.map((m) =>
				m.accountId === memberId ? { ...m, role: raw } : m
			);
		} else {
			memberError = res.error;
		}
		memberBusy = null;
	}

	type AdminTab = 'lager' | 'team' | 'allergien';
	const TABS: { key: AdminTab; label: string }[] = [
		{ key: 'lager', label: 'Lagerinfos' },
		{ key: 'allergien', label: 'Allergien' },
		{ key: 'team', label: 'Lagerteam' }
	];
	let tab = $state<AdminTab>('lager');

	/**
	 * The camp's own name and place.
	 *
	 * Writable deriveds rather than plain state: the autosave can rename the
	 * camp from under this page — it is the thing that gives a fresh camp its
	 * first name — and a local copy would show the old one until a reload.
	 */
	let campName = $derived(session.campName ?? '');
	let campPlace = $derived(session.campPlace ?? '');

	// Typing into the fields edits the store, which is what the autosave
	// watches. An empty name is left to the autosave to fill in rather than
	// sent as one: a camp with no name is rejected by the server.
	$effect(() => {
		session.campName = campName.trim() ? campName : null;
	});
	$effect(() => {
		session.campPlace = campPlace.trim() ? campPlace : null;
	});

	// Camp team. Adding somebody is a server call, so unlike the rest of this
	// page it has a button and a message of its own — the autosave cannot
	// carry a membership change, and must not look as though it had.
	let inviteEmail = $state('');
	let inviting = $state(false);
	let memberBusy = $state<string | null>(null);
	let memberError = $state<string | null>(null);

	/** The invitation just issued, so its link can be passed on by hand. */
	let lastInvite = $state<{ email: string; link: string; mailed: boolean } | null>(null);
	let copied = $state(false);

	async function copyInviteLink() {
		if (!lastInvite?.link) return;
		await navigator.clipboard.writeText(lastInvite.link);
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}

	async function dropInvitation(invitationId: string) {
		const campId = session.campId;
		if (!campId || memberBusy) return;
		memberBusy = invitationId;
		memberError = null;
		const result = await withdrawInvitation(campId, invitationId);
		memberBusy = null;
		if (!result.ok) {
			memberError = result.error;
			return;
		}
		await refreshMembers(campId);
	}

	async function inviteMember(event: SubmitEvent) {
		event.preventDefault();
		const campId = session.campId;
		if (!campId || inviting) return;
		inviting = true;
		memberError = null;
		const result = await addMember(campId, inviteEmail.trim(), inviteRole);
		inviting = false;
		if (!result.ok) {
			memberError = result.error;
			return;
		}
		// Two outcomes: joined straight away, or invited. The link comes back
		// either way the invitation case goes, because mail is not configured
		// everywhere — and a mail that silently failed looks exactly like one
		// that arrived.
		if (result.value.invitation) {
			lastInvite = {
				email: result.value.invitation.email,
				link: result.value.link ?? '',
				mailed: result.value.mailed === true
			};
		} else {
			lastInvite = null;
		}
		inviteEmail = '';
		await refreshMembers(campId);
	}

	async function dropMember(memberId: string) {
		const campId = session.campId;
		if (!campId || memberBusy) return;
		memberBusy = memberId;
		memberError = null;
		const result = await removeMember(campId, memberId);
		memberBusy = null;
		if (!result.ok) {
			memberError = result.error;
			return;
		}
		// A meal they were responsible for would otherwise keep an id that
		// now belongs to nobody on this camp.
		for (const meta of Object.values(session.plan?.meta ?? {})) {
			meta.cooks = meta.cooks.filter((c) => c !== memberId);
		}
		await refreshMembers(campId);
	}

	let deleting = $state(false);
	let deleteError = $state<string | null>(null);

	async function removeCamp() {
		const sure = confirm(
			`«${session.campName ?? 'Dieses Lager'}» endgültig löschen?\n\nDas Programm, der ` +
				`Menüplan und die Allergieangaben werden entfernt. Das lässt sich nicht rückgängig machen.`
		);
		if (!sure) return;
		deleting = true;
		deleteError = null;
		const id = session.campId;
		const result = id ? await deleteCamp(id) : { ok: true as const };
		deleting = false;
		if (!result.ok) {
			deleteError = result.error;
			return;
		}
		// Close it before leaving, or the autosave writes it straight back.
		closeCamp();
		clearStoredCamp();
		await goto(resolve('/meine-lager'), { invalidateAll: true });
	}

	const heads = $derived(totalHeadcount(ctx.groups));
	const campDays = $derived(session.program?.days.length ?? 0);

	/** Intolerance counts are *derived* from the profiles — entered once, not twice. */
	const allergenCounts = $derived.by(() => {
		const counts: Partial<Record<Allergen, number>> = {};
		for (const p of ctx.allergies) {
			for (const a of p.allergens) counts[a] = (counts[a] ?? 0) + 1;
		}
		return counts;
	});
	/** "2 × ohne Laktose, 1 × ohne Gluten" — empty when nothing is recorded yet. */
	const intolerancesNoted = $derived.by(() => {
		const parts: string[] = [];
		const lactose = allergenCounts.milch ?? 0;
		const gluten = allergenCounts.gluten ?? 0;
		if (lactose > 0) parts.push(`${lactose} × ohne Laktose`);
		if (gluten > 0) parts.push(`${gluten} × ohne Gluten`);
		return parts.join(', ');
	});
	const severeCount = $derived(ctx.allergies.filter((a) => a.severity === 'anaphylaxie').length);
	const budgetTotal = $derived(heads * campDays * ctx.budgetPerPersonDay);

	function addGroup() {
		ctx.groups.push({ role: 'teilnehmende', ageBand: '11-14', count: 0 });
	}
	function removeGroup(i: number) {
		ctx.groups.splice(i, 1);
	}

	function onCampType() {
		// Sensible default: tents rarely have an oven, houses usually do.
		ctx.equipment.backofen = ctx.campType === 'haus';
	}

	let kesselText = $state(ctx.equipment.kesselLiter.join(', '));
	function applyKessel() {
		ctx.equipment.kesselLiter = kesselText
			.split(',')
			.map((s) => Number(s.trim()))
			.filter((n) => !Number.isNaN(n) && n > 0);
	}

	let newPseudonym = $state('');
	let newSeverity = $state<Severity>('allergie');
	const newAllergens = new SvelteSet<Allergen>();
	const newHabits = new SvelteSet<DietHabit>();

	function toggleAllergen(a: Allergen) {
		if (newAllergens.has(a)) newAllergens.delete(a);
		else newAllergens.add(a);
	}
	function toggleHabit(h: DietHabit) {
		if (newHabits.has(h)) newHabits.delete(h);
		else newHabits.add(h);
	}
	const canAdd = $derived(
		newPseudonym.trim().length > 0 && (newAllergens.size > 0 || newHabits.size > 0)
	);
	function addProfile() {
		if (!canAdd) return;
		ctx.allergies.push({
			pseudonym: newPseudonym.trim(),
			allergens: [...newAllergens],
			severity: newSeverity,
			habits: [...newHabits]
		});
		newPseudonym = '';
		newAllergens.clear();
		newHabits.clear();
		newSeverity = 'allergie';
	}
	function removeProfile(i: number) {
		ctx.allergies.splice(i, 1);
	}
</script>

<svelte:head><title>Admin – Lagerküchen-Planer</title></svelte:head>

<div class="mx-auto max-w-4xl px-4 py-8">
	<h1 class="text-2xl font-semibold tracking-tight text-white">Admin</h1>
	<p class="mt-1 text-sm text-white/75">
		Wer kommt, wie wird gegessen, was steht in der Küche? Diese Angaben steuern den Menüplan, die
		Mengen und das Budget.
	</p>

	<!-- Live-Zusammenfassung -->
	<div class="ec-card mt-4 flex flex-wrap gap-x-8 gap-y-3 p-4">
		<div>
			<div class="text-2xl font-bold">{heads}</div>
			<div class="text-[10px] tracking-wide text-black/60 uppercase">Personen</div>
		</div>
		<div>
			<div class="text-2xl font-bold">{ctx.diet.vegetarisch + ctx.diet.vegan}</div>
			<div class="text-[10px] tracking-wide text-black/60 uppercase">
				Vegi ({ctx.diet.vegetarisch} / {ctx.diet.vegan} vegan)
			</div>
		</div>
		<div>
			<div class="text-2xl font-bold {severeCount > 0 ? 'text-red-400' : ''}">
				{ctx.allergies.length}
			</div>
			<div class="text-[10px] tracking-wide text-black/60 uppercase">
				Profile{#if severeCount > 0}<span class="text-red-400">
						· {severeCount} Anaphylaxie</span
					>{/if}
			</div>
		</div>
		<div>
			<div class="text-2xl font-bold">CHF {ctx.budgetPerPersonDay.toFixed(2)}</div>
			<div class="text-[10px] tracking-wide text-black/60 uppercase">pro Person/Tag</div>
		</div>
		{#if campDays > 0}
			<div>
				<div class="text-2xl font-bold">CHF {budgetTotal.toFixed(0)}</div>
				<div class="text-[10px] tracking-wide text-black/60 uppercase">
					Rahmen für {campDays} Tage
				</div>
			</div>
		{/if}
	</div>

	<!--
		eCamp's Admin is a set of tabs, and for good reason: what a camp *is*,
		who plans it and what people cannot eat are three different jobs, done
		by different people at different times. One page of eight cards made
		you scroll past all three to reach any one of them.
	-->
	<div class="mt-5 flex gap-1 border-b border-white/15">
		{#each TABS as t (t.key)}
			<button
				type="button"
				class="-mb-px border-b-2 px-4 py-2 text-sm font-medium transition-colors {tab === t.key
					? 'border-white text-white'
					: 'border-transparent text-white/60 hover:text-white/90'}"
				aria-current={tab === t.key ? 'page' : undefined}
				onclick={() => (tab = t.key)}>{t.label}</button
			>
		{/each}
	</div>

	<div class="mt-5 grid gap-5 lg:grid-cols-2">
		{#if tab === 'lager'}
			<!--
			Name, Ort und Löschen.

			These live in the camp rather than in the camp list, the way they do
			in eCamp. The list is for picking a camp; a row with three buttons
			on it is a row nobody reads. The two fields are written by the
			autosave like everything else here — there is no save button.
		-->
			<section class="ec-card p-5 lg:col-span-2">
				<h2 class="font-semibold text-gray-900">🏕️ Lager</h2>
				<p class="mt-0.5 text-xs text-gray-500">
					Name und Ort dieses Lagers. Beides wird automatisch gespeichert.
				</p>
				<div class="mt-3 grid gap-3 sm:max-w-xl sm:grid-cols-2">
					<label class="text-sm text-gray-600">
						Name
						<input
							class="mt-0.5 w-full rounded-lg border-gray-300 text-sm"
							bind:value={campName}
							maxlength="120"
							placeholder="Sommerlager"
						/>
					</label>
					<label class="text-sm text-gray-600">
						Ort (optional)
						<input
							class="mt-0.5 w-full rounded-lg border-gray-300 text-sm"
							bind:value={campPlace}
							maxlength="120"
							placeholder="Flims"
						/>
					</label>
				</div>
				<div class="mt-4 flex flex-wrap items-center gap-3">
					<!--
					The programme has no tab of its own any more — a camp is
					imported once and then planned. It still has to be
					reachable when the programme changes, and this is where a
					leader looks for what belongs to the camp rather than to
					the menu.
				-->
					<a class="ec-btn ec-btn--text" href={resolve('/import')}>Programm neu importieren</a>
					<button
						class="ec-btn ec-btn--text text-ec-error"
						disabled={deleting}
						onclick={removeCamp}
					>
						{deleting ? 'Löschen …' : 'Lager löschen'}
					</button>
					{#if deleteError}
						<span class="text-sm text-ec-error">{deleteError}</span>
					{/if}
				</div>
			</section>
		{/if}

		{#if tab === 'team'}
			<!--
				Lagerteam.

				eCamp shares a camp with other accounts; so does this. The
				owner names the address somebody signed up with, and from then
				on they see the camp in their own list, plan in it, and can be
				entered as responsible for a meal.

				Only existing accounts: an invitation to an address with no
				account would have to go by mail, and an undeliverable one
				would look from here exactly like a delivered one.
			-->
			<section class="ec-card p-5 lg:col-span-2">
				<h2 class="font-semibold text-gray-900">🧑‍🤝‍🧑 Lagerteam</h2>
				<p class="mt-0.5 text-xs text-gray-500">
					Wer dieses Lager mitplanen darf — und wer als Verantwortliche für ein Menü in Frage kommt.
				</p>

				{#if !session.campId}
					<p class="mt-3 text-sm text-gray-500">
						Das Lager wird gerade erst angelegt. Sobald es gespeichert ist, kannst du Leute
						hinzufügen.
					</p>
				{:else}
					<ul class="mt-3 divide-y divide-gray-100 border-y border-gray-100">
						{#each session.members as member (member.accountId)}
							<li class="flex items-center gap-3 py-2">
								<span class="ec-avatar ec-avatar--sm">{initialsOf(memberLabel(member))}</span>
								<span class="min-w-0 flex-1">
									<span class="block truncate text-sm font-medium text-gray-900"
										>{memberLabel(member)}</span
									>
									<span class="block truncate text-xs text-gray-500">{member.email}</span>
								</span>
								{#if member.owner}
									<span class="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600"
										>Besitzerin</span
									>
								{:else}
									<select
										class="rounded-lg border-gray-300 py-1 text-xs"
										aria-label="Rolle von {memberLabel(member)}"
										disabled={memberBusy === member.accountId || !mayManage}
										value={member.role}
										onchange={(e) => changeRole(member.accountId, e.currentTarget.value)}
									>
										{#each TEAM_ROLES as r (r.key)}<option value={r.key}>{r.label}</option>{/each}
									</select>
									<button
										class="ec-btn ec-btn--text text-xs text-ec-error"
										disabled={memberBusy === member.accountId}
										onclick={() => dropMember(member.accountId)}
									>
										{memberBusy === member.accountId ? 'Entfernen …' : 'Entfernen'}
									</button>
								{/if}
							</li>
						{/each}
					</ul>

					{#if session.invitations.length > 0}
						<!--
							Offene Einladungen.

							A team list that shows only the people who already said
							yes is a list somebody invites the same person twice
							from.
						-->
						<ul class="mt-3 divide-y divide-gray-100 border-b border-gray-100">
							{#each session.invitations as inv (inv.id)}
								<li class="flex items-center gap-3 py-2">
									<span
										class="flex h-7 w-7 items-center justify-center rounded-full bg-gray-100 text-xs text-gray-400"
										aria-hidden="true">✉</span
									>
									<span class="min-w-0 flex-1">
										<span class="block truncate text-sm text-gray-700">{inv.email}</span>
										<span class="block text-xs text-gray-400"
											>Eingeladen als {TEAM_ROLE_LABELS[inv.role]} · noch nicht angenommen</span
										>
									</span>
									<button
										class="ec-btn ec-btn--text text-xs text-ec-error"
										disabled={memberBusy === inv.id || !mayManage}
										onclick={() => dropInvitation(inv.id)}
									>
										{memberBusy === inv.id ? 'Zurückziehen …' : 'Zurückziehen'}
									</button>
								</li>
							{/each}
						</ul>
					{/if}

					{#if lastInvite}
						<div class="mt-3 rounded-lg border border-ec-primary/25 bg-ec-primary/5 p-3">
							<p class="text-sm text-gray-700">
								{#if lastInvite.mailed}
									Einladung an <strong>{lastInvite.email}</strong> verschickt.
								{:else}
									Einladung für <strong>{lastInvite.email}</strong> erstellt – der Mailversand ist auf
									diesem Server nicht eingerichtet, schick den Link selbst.
								{/if}
							</p>
							<div class="mt-2 flex flex-wrap items-center gap-2">
								<input
									class="min-w-0 flex-1 rounded border-gray-300 bg-white text-xs"
									readonly
									value={lastInvite.link}
									aria-label="Einladungslink"
								/>
								<button class="ec-btn ec-btn--outlined text-xs" onclick={copyInviteLink}
									>{copied ? 'Kopiert ✓' : 'Link kopieren'}</button
								>
							</div>
						</div>
					{/if}

					<form class="mt-3 flex flex-wrap items-end gap-2" onsubmit={inviteMember}>
						<label class="text-sm text-gray-600">
							E-Mail-Adresse
							<input
								type="email"
								class="mt-0.5 w-72 max-w-full rounded-lg border-gray-300 text-sm"
								bind:value={inviteEmail}
								maxlength="254"
								required
							/>
						</label>
						<label class="text-sm text-gray-600">
							Rolle
							<select
								class="mt-0.5 w-full rounded-lg border-gray-300 text-sm"
								bind:value={inviteRole}
							>
								{#each TEAM_ROLES as r (r.key)}<option value={r.key}>{r.label}</option>{/each}
							</select>
						</label>
						<button class="ec-btn ec-btn--primary" disabled={inviting || !mayManage}>
							{inviting ? 'Hinzufügen …' : 'Hinzufügen'}
						</button>
					</form>
					{#if memberError}
						<p class="mt-2 text-sm text-ec-error">{memberError}</p>
					{/if}
					<ul class="mt-2 space-y-0.5 text-xs text-gray-400">
						{#each TEAM_ROLES as r (r.key)}
							<li><strong class="text-gray-500">{r.label}</strong> – {r.hint}</li>
						{/each}
					</ul>
					<p class="mt-2 text-xs text-gray-400">
						Hat die Adresse schon ein Konto, ist die Person sofort dabei. Sonst bekommt sie eine
						Einladung per Mail und kann sich über den Link direkt ein Konto erstellen. Sie sieht
						danach das ganze Lager samt Allergie-Angaben; löschen kann es nur die Besitzerin.
					</p>
				{/if}
			</section>
		{/if}

		{#if tab === 'lager'}
			<!-- Rahmen -->
			<section class="ec-card p-5 lg:col-span-2">
				<h2 class="font-semibold text-gray-900">🗓️ Rahmen</h2>
				<p class="mt-0.5 text-xs text-gray-500">
					Saison und Lagerart bestimmen mit, welche Menüs optimal sind (warm/kalt, Ofen ja/nein).
				</p>
				<div class="mt-3 grid grid-cols-2 gap-3 sm:max-w-md">
					<label class="text-sm text-gray-600"
						>Jahreszeit
						<select
							class="mt-0.5 w-full rounded-lg border-gray-300 text-sm"
							bind:value={ctx.season}
						>
							{#each SEASONS as s (s)}<option value={s}>{SEASON_LABELS[s]}</option>{/each}
						</select>
					</label>
					<label class="text-sm text-gray-600"
						>Lagerart
						<select
							class="mt-0.5 w-full rounded-lg border-gray-300 text-sm"
							bind:value={ctx.campType}
							onchange={onCampType}
						>
							{#each CAMP_TYPES as c (c)}<option value={c}>{CAMP_TYPE_LABELS[c]}</option>{/each}
						</select>
					</label>
				</div>
			</section>

			<!-- Personen -->
			<section class="ec-card p-5">
				<h2 class="font-semibold text-gray-900">👥 Personen</h2>
				<p class="mt-0.5 text-xs text-gray-500">Rolle, Alter und Anzahl – steuert die Mengen.</p>
				<div class="mt-3 space-y-2">
					{#each ctx.groups as g, i (i)}
						<div class="flex flex-wrap items-center gap-2">
							<select class="flex-1 rounded-lg border-gray-300 text-sm" bind:value={g.role}>
								{#each ROLES as r (r)}<option value={r}>{ROLE_LABELS[r]}</option>{/each}
							</select>
							<select class="rounded-lg border-gray-300 text-sm" bind:value={g.ageBand}>
								{#each AGE_BANDS as a (a)}<option value={a}>{a} J.</option>{/each}
							</select>
							<input
								type="number"
								min="0"
								max={LIMITS.countPerGroup}
								class="w-20 rounded-lg border-gray-300 text-sm"
								value={g.count}
								oninput={(e) => (g.count = clampedIntegerInput(e, 0, LIMITS.countPerGroup))}
								onblur={(e) => normalizeNumberField(e, g.count)}
							/>
							<button
								class="text-gray-300 hover:text-red-600"
								onclick={() => removeGroup(i)}
								aria-label="entfernen">✕</button
							>
						</div>
					{/each}
				</div>
				<button
					class="mt-3 rounded-lg bg-gray-100 px-3 py-1.5 text-sm font-medium hover:bg-gray-200"
					onclick={addGroup}>+ Gruppe</button
				>
			</section>

			<!-- Ernährungsformen -->
			<section class="ec-card p-5">
				<h2 class="font-semibold text-gray-900">🥗 Ernährungsformen</h2>
				<p class="mt-0.5 text-xs text-gray-500">
					Anzahl Personen je Form – steuert den Vegi-Anteil im Menü.
				</p>
				<div class="mt-3 grid grid-cols-2 gap-3">
					{#each DIET_FORMS as form (form.key)}
						<label class="text-sm text-gray-600"
							>{form.label}
							<input
								type="number"
								min="0"
								max={LIMITS.dietCount}
								class="mt-0.5 w-full rounded-lg border-gray-300 text-sm"
								value={ctx.diet[form.key]}
								oninput={(e) => (ctx.diet[form.key] = clampedIntegerInput(e, 0, LIMITS.dietCount))}
								onblur={(e) => normalizeNumberField(e, ctx.diet[form.key])}
							/>
						</label>
					{/each}
				</div>
				<p class="mt-3 rounded-lg bg-ec-primary/5 px-3 py-2 text-xs text-ec-primary-dark">
					<strong>Laktose- und glutenfrei gehören nicht hierher.</strong> Das sind
					Unverträglichkeiten, keine Ernährungsformen – erfasse sie unten bei «Allergien &
					Ernährung», dann kennt der Planer auch den Schweregrad.
					{#if intolerancesNoted}
						<br />Bereits erfasst: {intolerancesNoted}.
					{/if}
				</p>
			</section>

			<!-- Küche -->
			<section class="ec-card p-5">
				<h2 class="font-semibold text-gray-900">🍳 Küchenausstattung</h2>
				<p class="mt-0.5 text-xs text-gray-500">
					Begrenzt, was gekocht werden kann – ohne Ofen fallen Ofengerichte automatisch weg.
				</p>
				<div class="mt-3 space-y-2 text-sm text-gray-600">
					<label class="flex items-center justify-between gap-2"
						>Gasbrenner / Kochstellen<input
							type="number"
							min="0"
							max={LIMITS.burners}
							class="w-24 rounded-lg border-gray-300"
							value={ctx.equipment.gasbrenner}
							oninput={(e) =>
								(ctx.equipment.gasbrenner = clampedIntegerInput(e, 0, LIMITS.burners))}
							onblur={(e) => normalizeNumberField(e, ctx.equipment.gasbrenner)}
						/></label
					>
					<label class="flex items-center justify-between gap-2"
						>Kessel (Liter, mit Komma)<input
							type="text"
							class="w-40 rounded-lg border-gray-300"
							bind:value={kesselText}
							onchange={applyKessel}
						/></label
					>
					<label class="flex items-center justify-between gap-2"
						>Backofen vorhanden<input
							type="checkbox"
							class="rounded"
							bind:checked={ctx.equipment.backofen}
						/></label
					>
					<label class="flex items-center justify-between gap-2"
						>Kühlkapazität (Liter)<input
							type="number"
							min="0"
							max={LIMITS.fridgeLiters}
							class="w-24 rounded-lg border-gray-300"
							value={ctx.equipment.kuehlkapazitaetLiter}
							oninput={(e) =>
								(ctx.equipment.kuehlkapazitaetLiter = clampedIntegerInput(
									e,
									0,
									LIMITS.fridgeLiters
								))}
							onblur={(e) => normalizeNumberField(e, ctx.equipment.kuehlkapazitaetLiter)}
						/></label
					>
				</div>
			</section>

			<!-- Budget -->
			<section class="ec-card p-5">
				<h2 class="font-semibold text-gray-900">💰 Budget</h2>
				<p class="mt-0.5 text-xs text-gray-500">
					Richtwert für Lagerküchen: CHF 10–14 pro Person und Tag.
				</p>
				<div class="mt-3 space-y-3 text-sm text-gray-600">
					<label class="block"
						>Budget CHF pro Person und Tag
						<div class="mt-1 flex items-center gap-3">
							<input
								type="range"
								min="5"
								max="25"
								step="0.5"
								class="flex-1 accent-ec-primary"
								bind:value={ctx.budgetPerPersonDay}
							/>
							<input
								type="number"
								min="0"
								max={LIMITS.budgetPerPersonDay}
								step="0.5"
								class="w-20 rounded-lg border-gray-300 text-sm"
								value={ctx.budgetPerPersonDay}
								oninput={(e) =>
									(ctx.budgetPerPersonDay = clampedInput(e, 0, LIMITS.budgetPerPersonDay))}
								onblur={(e) => normalizeNumberField(e, ctx.budgetPerPersonDay)}
							/>
						</div>
					</label>
					<div class="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600">
						{#if campDays > 0}
							Rahmen: <strong
								>{heads} Personen × {campDays} Tage × CHF {ctx.budgetPerPersonDay.toFixed(2)}
								= CHF {budgetTotal.toFixed(2)}</strong
							>
						{:else}
							Sobald ein Programm importiert ist, steht hier der Gesamtrahmen.
						{/if}
						<br />Die tatsächlich geplanten Kosten zeigt die Einkaufsseite.
					</div>
				</div>
			</section>
		{/if}

		{#if tab === 'allergien'}
			<!-- Allergien & Ernährung -->
			<section class="ec-card p-5 lg:col-span-2">
				<h2 class="font-semibold text-gray-900">⚠️ Allergien &amp; Ernährung</h2>
				<p class="mt-0.5 text-xs text-gray-500">
					Eine Zeile pro Person, <strong>nur Pseudonyme</strong> (z. B. TN-07) – keine Klarnamen. Der
					Planer meidet diese Gerichte aktiv; bei Anaphylaxie werden sie nie automatisch eingeplant.
				</p>

				{#if ctx.allergies.length > 0}
					<ul class="mt-3 space-y-1.5 text-sm">
						{#each ctx.allergies as a, i (i)}
							<li
								class="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg px-2 py-1.5 {a.severity ===
								'anaphylaxie'
									? 'bg-red-50'
									: 'bg-gray-50'}"
							>
								<span class="font-mono font-medium">{a.pseudonym}</span>
								{#if a.allergens.length > 0}
									<span
										class="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase {a.severity ===
										'anaphylaxie'
											? 'bg-red-600 text-white'
											: a.severity === 'allergie'
												? 'bg-amber-500 text-white'
												: 'bg-gray-300 text-gray-700'}"
										>{SEVERITIES.find((s) => s.key === a.severity)?.label}</span
									>
									<span class="text-xs text-gray-600"
										>{a.allergens.map(allergenLabel).join(', ')}</span
									>
								{/if}
								{#if a.habits && a.habits.length > 0}
									<span class="text-xs text-gray-400">· {a.habits.map(habitLabel).join(', ')}</span>
								{/if}
								<button
									class="ml-auto text-gray-300 hover:text-red-600"
									onclick={() => removeProfile(i)}
									aria-label="entfernen">✕</button
								>
							</li>
						{/each}
					</ul>
				{/if}

				<div class="mt-3 space-y-3 rounded-lg border border-dashed border-gray-300 p-3">
					<div class="flex flex-wrap items-center gap-2">
						<input
							type="text"
							placeholder="Pseudonym (TN-07)"
							class="w-36 rounded-lg border-gray-300 text-sm"
							bind:value={newPseudonym}
						/>
						<select class="rounded-lg border-gray-300 text-sm" bind:value={newSeverity}>
							{#each SEVERITIES as s (s.key)}<option value={s.key}>{s.label}</option>{/each}
						</select>
						<span class="text-xs text-gray-400"
							>{SEVERITIES.find((s) => s.key === newSeverity)?.hint}</span
						>
						<button
							class="ml-auto rounded-lg px-3 py-1.5 text-sm font-medium text-white {canAdd
								? 'bg-ec-primary hover:bg-ec-primary-dark'
								: 'cursor-not-allowed bg-gray-300'}"
							disabled={!canAdd}
							onclick={addProfile}>hinzufügen</button
						>
					</div>

					<div>
						<div class="text-[11px] font-semibold text-gray-500 uppercase">Allergene</div>
						<div class="mt-1 flex flex-wrap gap-1">
							{#each ALLERGENS as al (al.key)}
								<button
									type="button"
									onclick={() => toggleAllergen(al.key)}
									class="rounded-full px-2 py-0.5 text-[11px] {newAllergens.has(al.key)
										? 'bg-amber-500 text-white'
										: 'bg-gray-100 text-gray-500 hover:bg-gray-200'}">{al.label}</button
								>
							{/each}
						</div>
					</div>

					<div>
						<div class="text-[11px] font-semibold text-gray-500 uppercase">
							Gewohnheiten <span class="font-normal normal-case">(keine Gesundheitsdaten)</span>
						</div>
						<div class="mt-1 flex flex-wrap gap-1">
							{#each DIET_HABITS as h (h.key)}
								<button
									type="button"
									onclick={() => toggleHabit(h.key)}
									class="rounded-full px-2 py-0.5 text-[11px] {newHabits.has(h.key)
										? 'bg-ec-primary text-white'
										: 'bg-gray-100 text-gray-500 hover:bg-gray-200'}">{h.label}</button
								>
							{/each}
						</div>
					</div>
				</div>
			</section>
		{/if}
	</div>

	<div class="mt-6 flex justify-end">
		<a
			href={resolve('/menu')}
			class="inline-flex items-center rounded-lg bg-ec-primary px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-ec-primary-dark"
			>Weiter zum Menüplan →</a
		>
	</div>
</div>
