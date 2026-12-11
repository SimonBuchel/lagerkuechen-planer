import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isStringArray, readJson, readUnknownJson, removeKey, writeJson } from './local';

/** A minimal in-memory stand-in for the browser's localStorage. */
function installStorage(initial: Record<string, string> = {}) {
	const data = new Map(Object.entries(initial));
	const store = {
		getItem: (k: string) => data.get(k) ?? null,
		setItem: (k: string, v: string) => void data.set(k, v),
		removeItem: (k: string) => void data.delete(k),
		clear: () => data.clear(),
		key: (i: number) => [...data.keys()][i] ?? null,
		get length() {
			return data.size;
		}
	};
	vi.stubGlobal('localStorage', store);
	return { data, store };
}

const isNumberBox = (v: unknown): v is { n: number } =>
	typeof v === 'object' && v !== null && typeof (v as { n?: unknown }).n === 'number';

describe('readJson', () => {
	beforeEach(() => vi.unstubAllGlobals());

	it('returns a valid value', () => {
		installStorage({ box: '{"n":42}' });
		expect(readJson('box', isNumberBox)).toEqual({ n: 42 });
	});

	it('returns null for a missing key', () => {
		installStorage();
		expect(readJson('box', isNumberBox)).toBeNull();
	});

	it('returns null for invalid JSON instead of throwing', () => {
		installStorage({ box: '{not json' });
		expect(readJson('box', isNumberBox)).toBeNull();
	});

	it('rejects valid JSON of the wrong shape', () => {
		installStorage({ box: '{"n":"forty-two"}' });
		expect(readJson('box', isNumberBox)).toBeNull();
	});

	it('rejects JSON null and arrays when an object is expected', () => {
		installStorage({ box: 'null' });
		expect(readJson('box', isNumberBox)).toBeNull();
		installStorage({ box: '[1,2,3]' });
		expect(readJson('box', isNumberBox)).toBeNull();
	});

	it('returns null when there is no storage at all (SSR)', () => {
		vi.stubGlobal('localStorage', undefined);
		expect(readJson('box', isNumberBox)).toBeNull();
	});

	it('survives storage that throws on access', () => {
		vi.stubGlobal('localStorage', {
			getItem() {
				throw new Error('blocked');
			}
		});
		expect(readJson('box', isNumberBox)).toBeNull();
	});
});

describe('writeJson / removeKey', () => {
	beforeEach(() => vi.unstubAllGlobals());

	it('round-trips a value', () => {
		installStorage();
		writeJson('box', { n: 7 });
		expect(readJson('box', isNumberBox)).toEqual({ n: 7 });
	});

	it('does not throw when the quota is exceeded', () => {
		vi.stubGlobal('localStorage', {
			getItem: () => null,
			setItem() {
				throw new Error('QuotaExceededError');
			},
			removeItem() {
				throw new Error('nope');
			}
		});
		expect(() => writeJson('box', { n: 1 })).not.toThrow();
		expect(() => removeKey('box')).not.toThrow();
	});

	it('removes a key', () => {
		installStorage({ box: '{"n":1}' });
		removeKey('box');
		expect(readJson('box', isNumberBox)).toBeNull();
	});
});

describe('isStringArray', () => {
	it('accepts an array of strings, including empty', () => {
		expect(isStringArray([])).toBe(true);
		expect(isStringArray(['a', 'b'])).toBe(true);
	});

	it('rejects anything else', () => {
		expect(isStringArray(['a', 1])).toBe(false);
		expect(isStringArray('a')).toBe(false);
		expect(isStringArray(null)).toBe(false);
		expect(isStringArray({ 0: 'a' })).toBe(false);
	});
});

describe('readUnknownJson', () => {
	beforeEach(() => vi.unstubAllGlobals());

	it('returns the parsed value whatever its shape', () => {
		installStorage({ a: '{"x":1}', b: '"text"', c: '[1,2]' });
		expect(readUnknownJson('a')).toEqual({ x: 1 });
		expect(readUnknownJson('b')).toBe('text');
		expect(readUnknownJson('c')).toEqual([1, 2]);
	});

	it('returns null for a missing key or broken JSON', () => {
		installStorage({ bad: '{oops' });
		expect(readUnknownJson('missing')).toBeNull();
		expect(readUnknownJson('bad')).toBeNull();
	});

	it('returns null without storage', () => {
		vi.stubGlobal('localStorage', undefined);
		expect(readUnknownJson('a')).toBeNull();
	});
});
