/**
 * Where a position actually comes from.
 *
 * The complaint this answers: «Bouillon ist bereits im Lagerraum» — and it
 * gets bought again every year, because the shopping list has no way to say
 * so. eCamp lets a Materialliste name a person or a free text; the same idea,
 * narrowed to the one distinction a kitchen makes.
 *
 * Two deliberate decisions:
 *
 *  - **Supermarkt is the default and nobody picks it.** Marking every item
 *    would be forty decisions to express one exception. You mark the
 *    exceptions, which is the handful of things the Pfadi already owns.
 *
 *  - **A marked item does not disappear.** It moves to its own list — «Aus
 *    dem Materialraum mitnehmen» — with its own ticks. Otherwise the
 *    bouillon stops being bought *and* stops being packed, which is worse
 *    than buying it twice.
 *
 * Keyed by ingredient name, not by position: the Pfadi owns bouillon, not
 * «die Bouillon vom Grosseinkauf am Dienstag». Marking it once covers every
 * run it appears in.
 */

export type ItemSource = 'supermarkt' | 'materialraum';

export const SOURCE_LABELS: Record<ItemSource, string> = {
	supermarkt: 'Einkaufen',
	materialraum: 'Im Materialraum'
};

/** The stored set: the names that are *not* bought. */
export type SourceMap = ReadonlySet<string>;

/** Names are compared case- and space-insensitively, as people type them. */
export function normalizeName(name: string): string {
	return name.trim().toLowerCase();
}

export function sourceOf(sources: SourceMap, name: string): ItemSource {
	return sources.has(normalizeName(name)) ? 'materialraum' : 'supermarkt';
}

export function withSource(sources: SourceMap, name: string, source: ItemSource): Set<string> {
	const next = new Set(sources);
	if (source === 'materialraum') next.add(normalizeName(name));
	else next.delete(normalizeName(name));
	return next;
}

export function toggleSource(sources: SourceMap, name: string): Set<string> {
	return withSource(
		sources,
		name,
		sourceOf(sources, name) === 'materialraum' ? 'supermarkt' : 'materialraum'
	);
}

/**
 * Splits a list of positions into what is bought and what is fetched.
 *
 * Both halves come back, in the order they went in: the stockroom half is a
 * packing list, not a deletion.
 */
export function splitBySource<T extends { name: string }>(
	items: readonly T[],
	sources: SourceMap
): { buy: T[]; fetch: T[] } {
	const buy: T[] = [];
	const fetch: T[] = [];
	for (const item of items) {
		if (sourceOf(sources, item.name) === 'materialraum') fetch.push(item);
		else buy.push(item);
	}
	return { buy, fetch };
}

/** Reads a stored list of names, ignoring anything that is not one. */
export function sanitizeSources(raw: unknown): Set<string> {
	if (!Array.isArray(raw)) return new Set();
	return new Set(
		raw
			.filter((x): x is string => typeof x === 'string')
			.map(normalizeName)
			.filter(Boolean)
	);
}
