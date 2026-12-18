/**
 * The three things one does to a whole menu plan: propose a new one, empty it,
 * or ask the model for one.
 *
 * They lived in the list view, which is where the plan first had a page. The
 * calendar needs the same three, and a camp should not have two menus that
 * both claim to act on the plan and have to be kept saying the same thing. So
 * they live here, as functions over a programme and a context, and the view
 * that happens to host the menu calls them.
 */

import { autoAssign, buildPlan } from './plan';
import { planOptionsFor, ruleHitsFor } from './autoplan';
import { buildRecipeCatalog, type AiAssignment, type AiPlanInput } from './ai';
import { CAMP_TYPE_LABELS, SEASON_LABELS, vegiShare } from './diet';
import { habitLabel } from '$lib/diet/habits';
import { totalHeadcount } from '$lib/quantities/scale';
import type { MenuPlan } from './plan';
import type { ParsedProgram } from '$lib/parser/types';
import type { CampContext } from '$lib/stores/session.svelte';
import type { MealSlot } from '$lib/rules/types';

/** A fresh deterministic proposal for the whole camp. */
export function proposePlan(program: ParsedProgram, ctx: CampContext): MenuPlan {
	const hits = ruleHitsFor(program);
	return autoAssign(buildPlan(program), planOptionsFor(program, ctx, hits));
}

/** The same days with every slot empty, for someone who wants to start over. */
export function emptyPlan(program: ParsedProgram): MenuPlan {
	return buildPlan(program);
}

/** Everything the model needs to propose a plan, from the camp as it stands. */
export function aiPlanInput(program: ParsedProgram, ctx: CampContext): AiPlanInput {
	const hits = ruleHitsFor(program);
	const heads = totalHeadcount(ctx.groups);
	return {
		days: program.days.map((d, i) => ({
			index: i,
			date: d.date,
			label: `Tag ${i + 1}`,
			activities: (hits[i] ?? []).map((h) => h.label)
		})),
		heads,
		vegiPercent: Math.round(vegiShare(ctx.diet.vegetarisch, ctx.diet.vegan, heads) * 100),
		vegiPortions: ctx.diet.vegetarisch + ctx.diet.vegan,
		season: SEASON_LABELS[ctx.season],
		campType: CAMP_TYPE_LABELS[ctx.campType],
		dietSummary: `${ctx.diet.vegetarisch} vegetarisch, ${ctx.diet.vegan} vegan, ${ctx.diet.halal} halal, ${ctx.diet.koscher} koscher`,
		allergies: ctx.allergies.map((a) => ({
			pseudonym: a.pseudonym,
			severity: a.severity,
			allergens: a.allergens,
			habits: (a.habits ?? []).map(habitLabel)
		})),
		budgetTarget: ctx.budgetPerPersonDay,
		catalog: buildRecipeCatalog()
	};
}

/**
 * The model's answer, with every slot it left empty filled the usual way.
 *
 * A half-planned camp is worse than either a fully planned one or none at all,
 * and the deterministic planner is right there.
 */
export function applyAiAssignment(
	program: ParsedProgram,
	ctx: CampContext,
	assignment: AiAssignment
): MenuPlan {
	const hits = ruleHitsFor(program);
	const base = buildPlan(program);
	assignment.days.forEach((slots, i) => {
		if (!base.days[i]) return;
		for (const [slot, id] of Object.entries(slots)) {
			if (id) base.days[i].slots[slot as MealSlot] = id;
		}
	});
	return autoAssign(base, planOptionsFor(program, ctx, hits));
}
