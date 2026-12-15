import { describe, expect, it } from 'vitest';
import { continueTo } from './continue-to';

describe('continueTo', () => {
	it('falls back when there is nothing to go on', () => {
		expect(continueTo(null)).toBe('/meine-lager');
		expect(continueTo('')).toBe('/meine-lager');
		expect(continueTo(undefined, '/x')).toBe('/x');
	});

	it('keeps a local path, encoded or not', () => {
		expect(continueTo('/einladung/abc')).toBe('/einladung/abc');
		expect(continueTo('%2Feinladung%2Fabc')).toBe('/einladung/abc');
	});

	it('refuses to send anybody off this site', () => {
		expect(continueTo('https://evil.example/x')).toBe('/meine-lager');
		expect(continueTo('//evil.example/x')).toBe('/meine-lager');
		expect(continueTo('%2F%2Fevil.example')).toBe('/meine-lager');
		expect(continueTo('/\\evil.example')).toBe('/meine-lager');
		expect(continueTo('javascript:alert(1)')).toBe('/meine-lager');
	});

	it('refuses a header-splitting attempt and a broken encoding', () => {
		expect(continueTo('/ok\nLocation: https://evil.example')).toBe('/meine-lager');
		expect(continueTo('%E0%A4%A')).toBe('/meine-lager');
	});
});
