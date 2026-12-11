import { describe, expect, it } from 'vitest';
import { safeReturnTo } from './_flow';

describe('safeReturnTo', () => {
	it('keeps a plain in-app path', () => {
		expect(safeReturnTo('/import')).toBe('/import');
		expect(safeReturnTo('/menu?tag=3')).toBe('/menu?tag=3');
		expect(safeReturnTo('/dossier#hygiene')).toBe('/dossier#hygiene');
	});

	it('falls back when nothing was given', () => {
		expect(safeReturnTo(null)).toBe('/import');
		expect(safeReturnTo('')).toBe('/import');
		expect(safeReturnTo(null, '/menu')).toBe('/menu');
	});

	it('refuses an absolute URL to another site', () => {
		for (const hostile of [
			'https://evil.test/phish',
			'http://evil.test',
			'//evil.test/phish',
			'https://lagerkuechen-planer.vercel.app.evil.test/'
		]) {
			expect(safeReturnTo(hostile)).toBe('/import');
		}
	});

	it('refuses a protocol-relative URL disguised with backslashes', () => {
		// Some browsers normalise a backslash to a slash when resolving, so
		// "/\evil.test" can end up as "//evil.test".
		expect(safeReturnTo('/\\evil.test')).toBe('/import');
		expect(safeReturnTo('/\\/evil.test')).toBe('/import');
	});

	it('refuses a scheme that is not navigation', () => {
		expect(safeReturnTo('javascript:alert(1)')).toBe('/import');
		expect(safeReturnTo('data:text/html,<script>')).toBe('/import');
	});

	it('refuses a bare path without a leading slash', () => {
		expect(safeReturnTo('import')).toBe('/import');
		expect(safeReturnTo('evil.test')).toBe('/import');
	});
});
