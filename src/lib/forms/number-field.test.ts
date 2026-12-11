import { describe, expect, it } from 'vitest';
import { clampedInput, normalizeNumberField } from './number-field';

/** Builds an event that looks like one from a number input. */
function inputEvent(value: string): Event {
	const input = { valueAsNumber: value === '' ? NaN : Number(value), value } as HTMLInputElement;
	return { currentTarget: input } as unknown as Event;
}

describe('clampedInput', () => {
	it('passes a value inside the range through', () => {
		expect(clampedInput(inputEvent('25'), 0, 2000)).toBe(25);
	});

	it('clamps a negative value to the minimum', () => {
		expect(clampedInput(inputEvent('-50'), 0, 2000)).toBe(0);
	});

	it('clamps an absurd value to the maximum', () => {
		expect(clampedInput(inputEvent('999999999'), 0, 2000)).toBe(2000);
	});

	it('turns an empty field into the fallback, never NaN', () => {
		expect(clampedInput(inputEvent(''), 0, 2000)).toBe(0);
		expect(clampedInput(inputEvent(''), 0, 2000, 12)).toBe(12);
	});

	it('rejects Infinity', () => {
		expect(clampedInput(inputEvent('1e500'), 0, 2000)).toBe(0);
	});

	it('keeps fractions where they make sense, such as a budget', () => {
		expect(clampedInput(inputEvent('12.5'), 0, 1000)).toBe(12.5);
	});
});

describe('normalizeNumberField', () => {
	it('writes the stored value back into the field', () => {
		const event = inputEvent('-50');
		normalizeNumberField(event, 0);
		expect((event.currentTarget as HTMLInputElement).value).toBe('0');
	});
});
