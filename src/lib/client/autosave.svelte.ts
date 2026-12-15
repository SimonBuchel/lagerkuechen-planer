/**
 * Keeping the open camp in step with the server, without anybody pressing
 * anything (Phase 6).
 *
 * Until now a camp was saved by hand: plan the week, then remember to hit
 * "Aktuelles Lager speichern". That is the wrong shape for this app. Planning
 * happens over weeks, in short sittings, often on a phone in a tram — the
 * moment a save depends on remembering, the evening that is lost is the one
 * where somebody closed the tab mid-thought.
 *
 * So: every change writes, after a short pause, and a camp that does not yet
 * exist on the server is created the first time there is anything to save.
 *
 * What this deliberately does not do is merge. Two devices editing one camp
 * at the same time would need a real conflict model, and a wrong merge loses
 * work more quietly than no merge does. Instead the server's copy wins when a
 * camp is opened (see {@link syncOpenCamp}), and from then on this browser is
 * the one writing.
 */

import { session } from '$lib/stores/session.svelte';
import { campDates, refreshMembers, restore, snapshot } from './camp-sync';
import { createCamp, loadCamp, updateCamp } from './camps';
import { saveCampIdentity } from '$lib/storage/persist';
import type { ParsedProgram } from '$lib/parser/types';

/**
 * - `off` — nothing to sync: signed out, or no database on this deployment.
 * - `local` — a camp is open but only lives in this browser.
 * - `pending` — changed, waiting out the debounce.
 * - `saving` — a write is in flight.
 * - `saved` — everything is on the server.
 * - `error` — the last write failed; the change is still in the browser.
 */
export type SaveStatus = 'off' | 'local' | 'pending' | 'saving' | 'saved' | 'error';

export const saveState = $state<{ status: SaveStatus; error: string | null }>({
	status: 'off',
	error: null
});

/**
 * How long to wait after the last change.
 *
 * Long enough that dragging a meal across a week is one write rather than
 * thirty, short enough that "did that save?" never becomes a question.
 */
export const SAVE_DELAY_MS = 1200;

/**
 * Changes the store cannot see.
 *
 * The shopping list's ticks live in `localStorage`, not in the session store,
 * because they are per-device and have to survive without an account. Nothing
 * reactive changes when one is set, so the view that sets it says so here.
 */
const dirt = $state({ revision: 0 });

export function markCampDirty(): void {
	dirt.revision += 1;
}

/**
 * The name a camp gets when nobody has given it one: its start date.
 *
 * Just the date. It stands in a navigation tab beside the camp's sections,
 * where eCamp puts «LeiLa 4» — a placeholder that reads «Lager vom …» there
 * is three words of nothing, and it crowds out the sections next to it.
 */
export function defaultCampName(program: ParsedProgram | null): string {
	const [year, month, day] = campDates(program).startDate.split('-');
	return `${day}.${month}.${year}`;
}

/**
 * Pulls the open camp from the server before this browser starts writing.
 *
 * Without this, a laptop holding last week's copy in `localStorage` would
 * autosave it straight over the version planned on a phone since. Fetching
 * first makes the server the single source of truth at the moment a camp is
 * opened, which is the only moment the two can legitimately differ.
 *
 * @returns true when the camp was replaced with the server's copy.
 */
export async function syncOpenCamp(id: string): Promise<boolean> {
	const result = await loadCamp(id);
	if (!result.ok) return false;
	// Members first: restore drops an assignment to somebody who is not on
	// the camp, and with an empty list that would be everybody.
	await refreshMembers(id);
	const camp = result.value.camp;
	restore(camp.state, { id: camp.id, name: camp.name, place: camp.place });
	return true;
}

/**
 * Starts watching the session for changes. Call once, from the root layout,
 * inside an effect context.
 *
 * @param enabled whether saving is possible at all — signed in, with a
 *   database behind the deployment. Reading it inside the effect means the
 *   watch starts by itself once somebody signs in.
 */
export function startAutosave(enabled: () => boolean): void {
	let timer: ReturnType<typeof setTimeout> | null = null;
	/** The state as the server last saw it, or null before the first run. */
	let baseline: string | null = null;
	let inFlight = false;
	let changedWhileSaving = false;

	function schedule(): void {
		if (timer) clearTimeout(timer);
		timer = setTimeout(() => void flush(), SAVE_DELAY_MS);
	}

	/**
	 * Everything that counts as a change, as one string.
	 *
	 * Reading the whole camp is also what subscribes to it when this runs
	 * inside the effect: a shallow read would miss a changed meal three
	 * levels down. Called from `flush` it is just a comparison key.
	 *
	 * The name and the place are in here because they are edited like any
	 * other setting now. Leaving them out meant a rename showed up in the
	 * navigation bar and nowhere else.
	 */
	function fingerprint(): string {
		return JSON.stringify([
			session.program,
			session.plan,
			session.context,
			session.campName,
			session.campPlace,
			dirt.revision
		]);
	}

	async function flush(): Promise<void> {
		timer = null;
		if (inFlight) {
			changedWhileSaving = true;
			return;
		}
		const program = session.program;
		if (!program) return;

		inFlight = true;
		saveState.status = 'saving';

		// An empty name is not sent: the server rejects it, and the field it
		// came from is one the user is in the middle of clearing.
		const name = session.campName?.trim() || defaultCampName(program);
		const payload = snapshot(name, session.campPlace);
		const id = session.campId;
		const result = id ? await updateCamp(id, payload) : await createCamp(payload);

		inFlight = false;

		if (!result.ok) {
			// Deleted on another device: forget the id so the next write
			// recreates the camp rather than failing forever against a row
			// that is not coming back.
			if (id && result.status === 404) {
				session.campId = null;
				saveCampIdentity(null, session.campName, session.campPlace);
			}
			saveState.status = 'error';
			saveState.error = result.error;
			return;
		}

		const camp = result.value.camp;
		// A camp that was just created has an owner and nobody else, and the
		// owner is who the "Verantwortlich" picker most needs to offer.
		const created = !id;
		session.campId = camp.id;
		session.campName = camp.name;
		session.campPlace = camp.place;
		saveCampIdentity(camp.id, camp.name, camp.place);
		saveState.status = 'saved';
		saveState.error = null;

		// Writing the server's answer back changes the name — a camp that
		// had none now has the derived one. That is a change like any other
		// as far as the watcher is concerned, so the baseline moves with it
		// rather than letting the app save its own echo.
		baseline = fingerprint();

		if (created) void refreshMembers(camp.id);

		if (changedWhileSaving) {
			changedWhileSaving = false;
			schedule();
		}
	}

	// Hand the two manual entry points to the module-level wrappers, so a
	// component can flush or retry without holding a reference to the watcher.
	controls.flush = () => {
		if (timer) {
			clearTimeout(timer);
			timer = null;
			void flush();
		}
	};
	controls.retry = () => {
		if (saveState.status === 'error') void flush();
	};

	$effect(() => {
		const on = enabled();

		const current = fingerprint();

		if (!session.program) {
			saveState.status = 'off';
			return;
		}
		if (!on) {
			// A camp is open, but this browser is all there is: signed out, or
			// a deployment with no database behind it.
			saveState.status = 'local';
			return;
		}

		if (baseline === null) {
			baseline = current;
			// A camp with an id arrived from the server and matches it. One
			// without has never been saved, so fall through and create it.
			if (session.campId) {
				saveState.status = 'saved';
				return;
			}
		} else if (current === baseline) {
			return;
		} else {
			baseline = current;
		}

		saveState.status = 'pending';
		schedule();
	});

	// A tab being hidden is the last moment anything is guaranteed to run.
	// Closing it, switching apps on a phone, locking the screen — all of them
	// arrive here, and all of them could otherwise swallow the pause.
	$effect(() => {
		function onHide(): void {
			if (document.visibilityState === 'hidden') controls.flush();
		}
		document.addEventListener('visibilitychange', onHide);
		return () => {
			document.removeEventListener('visibilitychange', onHide);
			if (timer) clearTimeout(timer);
			controls.flush = noop;
			controls.retry = noop;
		};
	});
}

function noop(): void {}

/** Filled in by {@link startAutosave}; no-ops until then. */
const controls = { flush: noop, retry: noop };

/** Writes a pending change immediately instead of waiting out the pause. */
export function flushAutosave(): void {
	controls.flush();
}

/** Tries the last failed write again. Does nothing when nothing failed. */
export function retryAutosave(): void {
	controls.retry();
}
