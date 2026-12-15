/**
 * In-session shared state (Phase 3+). Holds the imported programme, the menu
 * plan and the camp context (people, diet, equipment, allergies) so the import
 * wizard, the menu planner and the quantities view can share them without a
 * database — persistence and consent come in Phase 5. Nothing is written to disk.
 */

import type { ParsedProgram } from '$lib/parser/types';
import { planIsStale, suggestPlan } from '$lib/menu/autoplan';
import type { MenuPlan } from '$lib/menu/plan';
import type { CampType, Season } from '$lib/menu/diet';
import type { AllergyProfile } from '$lib/allergens/types';
import type { CampInvitation, CampMember } from '$lib/server/camps';
import type {
	ActivityLevel,
	DietComposition,
	KitchenEquipment,
	PersonGroup
} from '$lib/quantities/types';

/** Everything the quantity engine needs about the camp (Kapitel 4). */
export interface CampContext {
	groups: PersonGroup[];
	diet: DietComposition;
	/** Default daily activity level (per-day override can come from the rules). */
	activity: ActivityLevel;
	equipment: KitchenEquipment;
	allergies: AllergyProfile[];
	/** Budget target in CHF per person and day (Kapitel 4 / 7.4). */
	budgetPerPersonDay: number;
	/** Buy in catering pack sizes. */
	/** Camp season — drives warm/cold dish choice. */
	season: Season;
	/** House vs. tent camp — drives oven/complexity choices. */
	campType: CampType;
}

// defaultCampContext lives in context-schema.ts, which has no runes and so
// can be imported by server code. Re-exported here, where callers expect it.
import { defaultCampContext } from './context-schema';
export { defaultCampContext };

export const session = $state<{
	program: ParsedProgram | null;
	plan: MenuPlan | null;
	context: CampContext;
	/**
	 * The open camp: its name and place, and its server id once it exists.
	 *
	 * The name is what the navigation shows, the way eCamp shows the camp it
	 * is in. The id is null only until the autosave has created the camp —
	 * and it stays null for good on a deployment without a database, where
	 * the browser's own copy is all there is.
	 *
	 * The place lives here too, even though nothing in the app displays it
	 * while planning: the autosave sends the whole camp on every write, and a
	 * field it cannot see is a field it would silently erase.
	 */
	campName: string | null;
	campPlace: string | null;
	campId: string | null;
	/**
	 * Everybody who may plan the open camp.
	 *
	 * Server truth, not part of the saved state: it is fetched when a camp is
	 * opened and refreshed when somebody is added or removed. Putting it in
	 * the state document would mean the autosave could write a membership
	 * list, and membership is not the browser's to decide.
	 */
	members: CampMember[];
	/** Invitations sent but not yet accepted. Server truth, like the members. */
	invitations: CampInvitation[];
}>({
	program: null,
	plan: null,
	context: defaultCampContext(),
	campName: null,
	campPlace: null,
	campId: null,
	members: [],
	invitations: []
});

/** Closes the open camp, so the app is back at the camp list. */
export function closeCamp(): void {
	session.program = null;
	session.plan = null;
	session.campName = null;
	session.campPlace = null;
	session.campId = null;
	session.members = [];
	session.invitations = [];
}

/**
 * Takes a freshly imported programme and immediately derives a suggested menu
 * plan from it, so every page has something to show no matter where the user
 * goes first.
 */
export function setProgram(program: ParsedProgram): void {
	session.program = program;
	session.plan = suggestPlan(program, session.context);
}

/**
 * Makes sure a plan exists and matches the current programme. Pages call this
 * instead of each building their own plan.
 */
export function ensurePlan(): void {
	const program = session.program;
	if (program && planIsStale(session.plan, program)) {
		session.plan = suggestPlan(program, session.context);
	}
}
