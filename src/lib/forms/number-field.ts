/**
 * Clamping for number inputs.
 *
 * `<input type="number" min="0">` is not a guarantee: `min` and `max` only
 * block stepping and form submission, so a typed or pasted value reaches the
 * state unchecked. A negative head count or a mistyped extra digit then
 * spreads through every downstream calculation — a camp for a billion people
 * is not a validation error anywhere, just a very slow shopping list.
 *
 * Bound inputs therefore clamp on the way in, against the same limits the
 * stored-data validator uses.
 */

import { clampNumber, LIMITS } from '../stores/context-schema';

export { LIMITS };

/**
 * Reads the clamped value of the input that fired `event`.
 *
 * An empty field yields `fallback` rather than `NaN`, so the state is always a
 * usable number. The visible text is left alone while typing — correcting it
 * mid-keystroke would fight the user — and is normalised by
 * {@link normalizeNumberField} on blur.
 *
 * @param fallback value for an empty or unreadable field; defaults to `min`
 */
export function clampedInput(event: Event, min: number, max: number, fallback = min): number {
	const input = event.currentTarget as HTMLInputElement;
	return clampNumber(input.valueAsNumber, min, max, fallback);
}

/** On blur, shows the value that was actually stored. */
export function normalizeNumberField(event: Event, stored: number): void {
	const input = event.currentTarget as HTMLInputElement;
	input.value = String(stored);
}

/** Like {@link clampedInput}, for fields that only accept whole numbers. */
export function clampedIntegerInput(
	event: Event,
	min: number,
	max: number,
	fallback = min
): number {
	return Math.round(clampedInput(event, min, max, fallback));
}
