import { describe, expect, it } from 'vitest';
import { looksLikePdf, timingSafeCompare } from './security';

describe('timingSafeCompare', () => {
	it('accepts identical values', () => {
		expect(timingSafeCompare('s3cret', 's3cret')).toBe(true);
	});

	it('rejects different values', () => {
		expect(timingSafeCompare('s3cret', 's3crex')).toBe(false);
	});

	it('rejects values of different length without throwing', () => {
		expect(timingSafeCompare('short', 'much-longer-secret')).toBe(false);
		expect(timingSafeCompare('', 'x')).toBe(false);
	});

	it('handles empty values and unicode', () => {
		expect(timingSafeCompare('', '')).toBe(true);
		expect(timingSafeCompare('schlüssel', 'schlüssel')).toBe(true);
		expect(timingSafeCompare('schlüssel', 'schlussel')).toBe(false);
	});
});

describe('looksLikePdf', () => {
	const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);

	it('accepts a PDF header', () => {
		expect(looksLikePdf(pdf)).toBe(true);
	});

	it('rejects other content', () => {
		expect(looksLikePdf(new TextEncoder().encode('<html></html>'))).toBe(false);
		expect(looksLikePdf(new Uint8Array([0x50, 0x4b, 0x03, 0x04]))).toBe(false); // zip
	});

	it('rejects input too short to decide', () => {
		expect(looksLikePdf(new Uint8Array([0x25, 0x50]))).toBe(false);
		expect(looksLikePdf(new Uint8Array())).toBe(false);
	});
});
