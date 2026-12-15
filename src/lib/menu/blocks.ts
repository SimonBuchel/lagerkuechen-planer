/**
 * The blocks a meal's page is built from.
 *
 * eCamp's activity page is not a fixed form: it is a white page of blocks
 * that a camp arranges for itself — move one, throw one out, add another.
 * A meal is planned the same way. A kitchen that writes everything into the
 * notes wants the notes at the top; one that cooks from the recipe wants the
 * steps there. Neither should have to scroll past the other's block.
 *
 * What the blocks may *not* do is hide a warning, so the allergy warnings sit
 * outside this system, in a strip under the header that is always drawn
 * (Kapitel 7.2).
 *
 * Pure data and pure functions: the page renders what this says, and nothing
 * here knows that a page exists.
 */

/** Every block a meal can show. */
export const BLOCK_IDS = ['personen', 'zutaten', 'zubereitung', 'notizen'] as const;

export type BlockId = (typeof BLOCK_IDS)[number];

/**
 * The arrangement a meal starts with: who eats and when, what goes in, how
 * it is made, and what the kitchen wants to remember. The order a cook
 * works in.
 */
export const DEFAULT_BLOCKS: readonly BlockId[] = ['personen', 'zutaten', 'zubereitung', 'notizen'];

export const BLOCK_LABELS: Record<BlockId, string> = {
	personen: 'Personen & Zeit',
	zutaten: 'Zutaten',
	zubereitung: 'Zubereitung',
	notizen: 'Notizen'
};

export const BLOCK_HINTS: Record<BlockId, string> = {
	personen: 'Wie viele hier essen und wann gekocht wird. Die Mengen folgen daraus.',
	zutaten: 'Die Zutaten dieses Gerichts, hochgerechnet — gleiche Rechnung wie im Einkauf.',
	zubereitung: 'Die Schritte aus dem Rezept.',
	notizen: 'Was die Küche sich für dieses Menü merken will.'
};

/** A quiet mark per block, drawn in the same line weight as the navigation. */
export const BLOCK_ICONS: Record<BlockId, string> = {
	personen:
		'M8.5 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M3 19c0-2.8 2.5-4.5 5.5-4.5S14 16.2 14 19M16 11a2.5 2.5 0 1 0 0-5M17 14.8c2.4.4 4 1.9 4 4.2',
	zutaten:
		'M3.5 8.5h17l-1.6 10.1a1.8 1.8 0 0 1-1.8 1.4H6.9a1.8 1.8 0 0 1-1.8-1.4zM8 8.5a4 4 0 0 1 8 0M10 12v4M14 12v4',
	zubereitung: 'M12 6.5S10 4.5 4 4.5v13c6 0 8 2 8 2s2-2 8-2v-13c-6 0-8 2-8 2zM12 6.5v13',
	notizen: 'M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17zM14 7l3 3'
};

/** The blocks a meal shows, in order. `null` means nobody rearranged it. */
export function blocksOf(stored: readonly BlockId[] | null | undefined): BlockId[] {
	return stored ? [...stored] : [...DEFAULT_BLOCKS];
}

/** The blocks that are not on the page, offered for adding back. */
export function missingBlocks(shown: readonly BlockId[]): BlockId[] {
	return BLOCK_IDS.filter((id) => !shown.includes(id));
}

/**
 * Moves a block one place up or down. Out of range is a no-op rather than an
 * error: the button at the top of the list is simply spent.
 */
export function moveBlock(shown: readonly BlockId[], id: BlockId, delta: -1 | 1): BlockId[] {
	const from = shown.indexOf(id);
	const to = from + delta;
	if (from < 0 || to < 0 || to >= shown.length) return [...shown];
	const next = [...shown];
	[next[from], next[to]] = [next[to], next[from]];
	return next;
}

/**
 * Moves a block to where another one sits — what dropping it there means.
 *
 * Dragged down, it lands after the block it was dropped on; dragged up,
 * before it. Both come out of the same splice: take it out, then put it back
 * at the target's index, which has shifted by one in exactly the case where
 * "after" is wanted.
 */
export function reorderBlock(shown: readonly BlockId[], id: BlockId, target: BlockId): BlockId[] {
	const from = shown.indexOf(id);
	const to = shown.indexOf(target);
	if (from < 0 || to < 0 || from === to) return [...shown];
	const next = shown.filter((b) => b !== id);
	next.splice(to, 0, id);
	return next;
}

export function removeBlock(shown: readonly BlockId[], id: BlockId): BlockId[] {
	return shown.filter((b) => b !== id);
}

/** Adds a block back, at the end, where eCamp adds one. Twice is once. */
export function addBlock(shown: readonly BlockId[], id: BlockId): BlockId[] {
	return shown.includes(id) ? [...shown] : [...shown, id];
}

/**
 * Reads an arrangement back out of stored state.
 *
 * Unknown ids are dropped and duplicates collapsed, so a block renamed in a
 * later version cannot leave an empty frame on the page. An arrangement that
 * matches the default is stored as `null`, which keeps a meal nobody touched
 * out of the saved document — and lets a later change to the default reach
 * every such meal.
 */
export function sanitizeBlocks(raw: unknown): BlockId[] | null {
	if (!Array.isArray(raw)) return null;
	const seen = new Set<BlockId>();
	for (const entry of raw) {
		if (typeof entry === 'string' && (BLOCK_IDS as readonly string[]).includes(entry)) {
			seen.add(entry as BlockId);
		}
	}
	const next = BLOCK_IDS.filter((id) => seen.has(id));
	// Order matters, so rebuild it from the input rather than from BLOCK_IDS.
	const ordered = raw.filter(
		(entry): entry is BlockId => typeof entry === 'string' && next.includes(entry as BlockId)
	);
	const unique = [...new Set(ordered)];
	if (unique.length === 0) return null;
	return isDefault(unique) ? null : unique;
}

/** Whether an arrangement is the one every meal starts with. */
export function isDefault(shown: readonly BlockId[]): boolean {
	return shown.length === DEFAULT_BLOCKS.length && shown.every((id, i) => id === DEFAULT_BLOCKS[i]);
}
