/**
 * Safe access to `localStorage`.
 *
 * Everything in the browser's storage is untrusted input: it survives across
 * versions, it can be edited by hand, another tab may have written a different
 * shape, and in private mode writing can throw outright. A bare
 * `JSON.parse(localStorage.getItem(...))` therefore has three failure modes —
 * no storage at all (SSR), invalid JSON, and valid JSON of the wrong shape —
 * and the third one is the dangerous one, because it fails later and far away
 * from the cause.
 *
 * These helpers never throw and never return an unvalidated value.
 */

/** Narrows an unknown parsed value to the expected shape. */
export type Guard<T> = (value: unknown) => value is T;

function storage(): Storage | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		// Accessing localStorage throws when cookies/storage are blocked.
		return null;
	}
}

/**
 * Reads and validates a JSON value.
 *
 * @returns the value when it is present and passes `isValid`, otherwise `null`.
 */
export function readJson<T>(key: string, isValid: Guard<T>): T | null {
	const store = storage();
	if (!store) return null;
	try {
		const raw = store.getItem(key);
		if (raw === null) return null;
		const parsed: unknown = JSON.parse(raw);
		return isValid(parsed) ? parsed : null;
	} catch {
		return null;
	}
}

/**
 * Reads a JSON value without validating its shape.
 *
 * For callers that validate afterwards themselves — a sanitiser that repairs a
 * value field by field needs the raw parse, not a yes/no verdict.
 */
export function readUnknownJson(key: string): unknown {
	const store = storage();
	if (!store) return null;
	try {
		const raw = store.getItem(key);
		return raw === null ? null : (JSON.parse(raw) as unknown);
	} catch {
		return null;
	}
}

/** Writes a JSON value, silently doing nothing when storage is unavailable. */
export function writeJson(key: string, value: unknown): void {
	const store = storage();
	if (!store) return;
	try {
		store.setItem(key, JSON.stringify(value));
	} catch {
		// Quota exceeded or storage disabled — losing a cached value is acceptable.
	}
}

/** Removes a key, silently doing nothing when storage is unavailable. */
export function removeKey(key: string): void {
	const store = storage();
	if (!store) return;
	try {
		store.removeItem(key);
	} catch {
		/* nothing to do */
	}
}

/** Guard for an array of strings — the shape used for simple id lists. */
export function isStringArray(value: unknown): value is string[] {
	return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}
