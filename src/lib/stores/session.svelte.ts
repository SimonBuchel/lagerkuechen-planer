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
	grossverbraucher: boolean;
	/** Camp season — drives warm/cold dish choice. */
	season: Season;
	/** House vs. tent camp — drives oven/complexity choices. */
	campType: CampType;
}

/** The starting point for a new camp: a plausible, coherent tent camp. */
export function defaultCampContext(): CampContext {
	return {
		groups: [
			{ role: 'teilnehmende', ageBand: '11-14', count: 24 },
			{ role: 'leitende', ageBand: '18+', count: 5 },
			{ role: 'kuechenteam', ageBand: '18+', count: 2 }
		],
		diet: { vegetarisch: 3, vegan: 1, halal: 0, koscher: 0 },
		activity: 'normal',
		// Default is a tent camp, so no oven by default (stays coherent with campType).
		equipment: { gasbrenner: 4, kesselLiter: [30, 50], backofen: false, kuehlkapazitaetLiter: 200 },
		allergies: [],
		budgetPerPersonDay: 12,
		grossverbraucher: false,
		season: 'sommer',
		campType: 'zelt'
	};
}

export const session = $state<{
	program: ParsedProgram | null;
	plan: MenuPlan | null;
	context: CampContext;
}>({
	program: null,
	plan: null,
	context: defaultCampContext()
});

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
