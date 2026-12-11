/**
 * The planning *policy*: how a camp programme plus the camp context turn into a
 * concrete menu plan.
 *
 * This used to live inside the menu page, which meant the plan only came into
 * existence once the user had visited that page — the shopping list and the
 * dossier showed "no plan" when opened directly. The policy belongs to the
 * model, not to one view, so every page can rely on a plan being there.
 *
 * Pure functions: same programme and context in, same plan out.
 */

import type { ParsedProgram } from '../parser/types';
import { evaluateProgram, toProgramDays } from '../rules/engine';
import type { RuleHit } from '../rules/types';
import { vegiShare } from './diet';
import { autoAssign, buildPlan, type AutoAssignOptions, type MenuPlan } from './plan';
import { totalHeadcount } from '../quantities/scale';
import type { AllergyProfile } from '../allergens/types';
import type { CampType, Season } from './diet';
import type { DietComposition, KitchenEquipment, PersonGroup } from '../quantities/types';

/** What the planner needs to know about the camp. */
export interface PlanningContext {
	groups: PersonGroup[];
	diet: DietComposition;
	equipment: KitchenEquipment;
	allergies: AllergyProfile[];
	season: Season;
	campType: CampType;
}

/** Days this active earn an afternoon snack — not every day gets one. */
const ZVIERI_RULE_IDS = ['wanderung', 'lagerbau', 'ganztagesausflug', 'baden'];

/** Festive days that earn a dessert on top of the regular rhythm. */
const DESSERT_RULE_IDS = ['besuchstag', 'feier', 'party', 'abreise'];

/** Dessert on every second day, so it stays a treat rather than a routine. */
const DESSERT_RHYTHM = 2;

function hasAnyRule(hits: RuleHit[], ruleIds: string[]): boolean {
	return hits.some((hit) => ruleIds.includes(hit.ruleId));
}

function dayIndices(program: ParsedProgram): number[] {
	return program.days.map((_, index) => index);
}

/** Derives the auto-planner options from the programme and the camp context. */
export function planOptionsFor(
	program: ParsedProgram,
	ctx: PlanningContext,
	ruleHits: RuleHit[][]
): AutoAssignOptions {
	const hitsOn = (day: number): RuleHit[] => ruleHits[day] ?? [];
	const indices = dayIndices(program);

	const zvieriDays = new Set(indices.filter((day) => hasAnyRule(hitsOn(day), ZVIERI_RULE_IDS)));
	const dessertDays = new Set(
		indices.filter((day) => day % DESSERT_RHYTHM === 0 || hasAnyRule(hitsOn(day), DESSERT_RULE_IDS))
	);

	const hasOven = ctx.equipment.backofen;

	return {
		vegiShare: vegiShare(ctx.diet.vegetarisch, ctx.diet.vegan, totalHeadcount(ctx.groups)),
		season: ctx.season,
		campType: ctx.campType,
		dessertDays,
		zvieriDays,
		// Allergies and habits of the actual group steer the choice; a dish with an
		// anaphylaxis allergen is never auto-planned.
		allergies: ctx.allergies,
		// Never suggest an oven dish to a kitchen that has no oven.
		exclude: (recipe) => recipe.cooking.brauchtOfen && !hasOven
	};
}

/** The rule hits per day, as the planner and the menu view both need them. */
export function ruleHitsFor(program: ParsedProgram): RuleHit[][] {
	return evaluateProgram(toProgramDays(program.days));
}

/**
 * Builds a complete suggested menu plan for the programme. Every assignment is
 * a suggestion the user can override.
 */
export function suggestPlan(program: ParsedProgram, ctx: PlanningContext): MenuPlan {
	const ruleHits = ruleHitsFor(program);
	return autoAssign(buildPlan(program), planOptionsFor(program, ctx, ruleHits));
}

/**
 * True when the plan no longer matches the programme (missing, or a different
 * number of days after a re-import) and has to be rebuilt.
 */
export function planIsStale(plan: MenuPlan | null, program: ParsedProgram | null): boolean {
	if (!program) return false;
	return plan === null || plan.days.length !== program.days.length;
}
