import { describe, expect, it } from 'vitest';
import { formatAmount } from './format';

describe('formatAmount', () => {
	it('keeps small amounts in the base unit', () => {
		expect(formatAmount(850, 'g')).toBe('850 g');
		expect(formatAmount(400, 'ml')).toBe('400 ml');
	});

	it('switches to kg and l past a thousand, so the number stays readable', () => {
		expect(formatAmount(1250, 'g')).toBe('1.25 kg');
		expect(formatAmount(2000, 'ml')).toBe('2.00 l');
	});

	it('counts pieces as whole pieces', () => {
		expect(formatAmount(12.4, 'stk')).toBe('12 Stk');
	});
});
