/**
 * Dietary habits as a **controlled list** (Kapitel 8).
 *
 * These are preferences and conventions ("eats no pork", "nothing spicy"), not
 * health data: there is deliberately no free-text field, and no diagnosis is
 * ever stored. Medical intolerances belong in the allergen list
 * (`lib/allergens`), where they carry a severity; an actual eating disorder is a
 * medical matter that stays with the camp leadership on paper and never enters
 * this system.
 *
 * Each habit maps to an ingredient-name pattern so the auto-planner can
 * actually honour it instead of only printing it. The patterns are heuristics
 * over Swiss ingredient names and are intentionally conservative.
 */

export type DietHabit =
	| 'kein_schweinefleisch'
	| 'kein_rindfleisch'
	| 'kein_fisch'
	| 'keine_pilze'
	| 'keine_zwiebeln'
	| 'nicht_scharf'
	| 'kleine_portion'
	| 'grosse_portion';

export interface DietHabitInfo {
	key: DietHabit;
	label: string;
	/**
	 * Ingredient names matching this pattern conflict with the habit. `null` for
	 * habits that say nothing about ingredients (portion size).
	 */
	pattern: RegExp | null;
}

export const DIET_HABITS: readonly DietHabitInfo[] = [
	{
		key: 'kein_schweinefleisch',
		label: 'Kein Schweinefleisch',
		// In Swiss camp cooking these are pork by default.
		pattern: /schwein|speck|schinken|salami|cervelat|wienerli|bratwurst|fleischk[äa]se|lardon/i
	},
	{
		key: 'kein_rindfleisch',
		label: 'Kein Rindfleisch',
		pattern: /rind|beef|voressen|siedfleisch/i
	},
	{
		key: 'kein_fisch',
		label: 'Kein Fisch / Meeresfrüchte',
		pattern: /fisch|thon|thunfisch|lachs|crevette|garnele|muschel|sardine|anchovis/i
	},
	{ key: 'keine_pilze', label: 'Keine Pilze', pattern: /pilz|champignon|steinpilz|morchel/i },
	{
		key: 'keine_zwiebeln',
		label: 'Keine Zwiebeln / Knoblauch',
		pattern: /zwiebel|knoblauch|schalotte|lauch/i
	},
	{
		key: 'nicht_scharf',
		label: 'Nichts Scharfes',
		pattern: /chili|peperoncini|curry|harissa|sambal|cayenne|paprika scharf/i
	},
	{ key: 'kleine_portion', label: 'Kleine Portion', pattern: null },
	{ key: 'grosse_portion', label: 'Grosse Portion', pattern: null }
];

const INFO_BY_KEY = new Map(DIET_HABITS.map((h) => [h.key, h]));

/** Human-readable label for a habit key. */
export function habitLabel(key: DietHabit): string {
	return INFO_BY_KEY.get(key)?.label ?? key;
}

/** The pattern of a habit, or `null` when it says nothing about ingredients. */
export function habitPattern(key: DietHabit): RegExp | null {
	return INFO_BY_KEY.get(key)?.pattern ?? null;
}

/** The set of all valid habit keys, for validating input. */
export const DIET_HABIT_KEYS: ReadonlySet<DietHabit> = new Set(DIET_HABITS.map((h) => h.key));

/** Ingredient names from the given list that conflict with the habit. */
export function habitConflicts(key: DietHabit, ingredientNames: string[]): string[] {
	const pattern = habitPattern(key);
	if (!pattern) return [];
	return ingredientNames.filter((name) => pattern.test(name));
}
