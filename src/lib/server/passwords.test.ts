import { describe, expect, it } from 'vitest';
import {
	MAX_PASSWORD_LENGTH,
	MIN_PASSWORD_LENGTH,
	checkPassword,
	hashPassword,
	needsRehash,
	passwordMessage,
	verifyPassword
} from './passwords';

// scrypt at OWASP cost is deliberately slow; a handful of hashes per test.
const SLOW = 20_000;

/** A syntactically valid stored hash with the given parameters. */
function storedHash(n: number, r = 8, p = 1): string {
	return ['scrypt', n, r, p, 'a'.repeat(22), 'b'.repeat(86)].join('$');
}

describe('checkPassword', () => {
	it('accepts a decent passphrase', () => {
		expect(checkPassword('Zelt im Regen 2026')).toBeNull();
	});

	it('refuses one that is too short', () => {
		expect(checkPassword('a'.repeat(MIN_PASSWORD_LENGTH - 1))).toBe('too-short');
		expect(checkPassword('')).toBe('too-short');
	});

	it('refuses one that is absurdly long', () => {
		expect(checkPassword('a'.repeat(MAX_PASSWORD_LENGTH + 1))).toBe('too-long');
	});

	it('refuses what people type when told "ten characters"', () => {
		expect(checkPassword('passwort123')).toBe('too-common');
		expect(checkPassword('Passwort123')).toBe('too-common');
		expect(checkPassword('QWERTZUIOP')).toBe('too-common');
	});

	it('has a message for every problem, and it says what to do', () => {
		for (const problem of ['too-short', 'too-long', 'too-common'] as const) {
			expect(passwordMessage(problem).length).toBeGreaterThan(20);
		}
	});
});

describe('hashPassword / verifyPassword', () => {
	it(
		'accepts the right password and refuses a wrong one',
		async () => {
			const stored = await hashPassword('Zelt im Regen 2026');
			expect(await verifyPassword('Zelt im Regen 2026', stored)).toBe(true);
			expect(await verifyPassword('Zelt im Regen 2027', stored)).toBe(false);
			expect(await verifyPassword('', stored)).toBe(false);
		},
		SLOW
	);

	it(
		'salts, so the same password hashes differently every time',
		async () => {
			const a = await hashPassword('Zelt im Regen 2026');
			const b = await hashPassword('Zelt im Regen 2026');
			expect(a).not.toBe(b);
			// Both still verify: the salt travels with the hash.
			expect(await verifyPassword('Zelt im Regen 2026', b)).toBe(true);
		},
		SLOW
	);

	it(
		'normalises unicode, so the same characters match however they were typed',
		async () => {
			// "a" with a diaeresis as one code point, and as two.
			const composed = 'Käsespätzli 2026';
			const decomposed = 'Käsespätzli 2026';
			expect(composed).not.toBe(decomposed);
			const stored = await hashPassword(composed);
			expect(await verifyPassword(decomposed, stored)).toBe(true);
		},
		SLOW
	);

	it(
		'stores its own parameters, so the cost can be raised later',
		async () => {
			const stored = await hashPassword('Zelt im Regen 2026');
			expect(stored.startsWith('scrypt$')).toBe(true);
			expect(stored.split('$')).toHaveLength(6);
			expect(needsRehash(stored)).toBe(false);
		},
		SLOW
	);

	it('returns false for an unreadable hash rather than throwing', async () => {
		for (const broken of ['', 'nonsense', 'scrypt$$$$', 'bcrypt$1$2$3$a$b', 'scrypt$a$b$c$d$e']) {
			expect(await verifyPassword('Zelt im Regen 2026', broken)).toBe(false);
		}
	});

	it('refuses a hash claiming an absurd cost instead of hanging on it', async () => {
		// N = 2^30 would take minutes and hundreds of megabytes. A stored hash
		// is attacker-controlled the moment the database can be written to.
		const started = Date.now();
		expect(await verifyPassword('Zelt im Regen 2026', storedHash(2 ** 30))).toBe(false);
		expect(Date.now() - started).toBeLessThan(1000);
	});

	it(
		'refuses an over-long candidate without hashing it',
		async () => {
			const stored = await hashPassword('Zelt im Regen 2026');
			const started = Date.now();
			expect(await verifyPassword('x'.repeat(100_000), stored)).toBe(false);
			expect(Date.now() - started).toBeLessThan(500);
		},
		SLOW
	);

	it('marks a weaker hash for upgrading', () => {
		expect(needsRehash(storedHash(16_384))).toBe(true);
		expect(needsRehash('kaputt')).toBe(true);
	});
});
