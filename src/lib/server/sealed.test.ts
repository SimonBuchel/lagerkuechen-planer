import { describe, expect, it } from 'vitest';
import { seal, SealError, unseal } from './sealed';

const SECRET = 'a-test-secret-of-sufficient-length';
const OTHER = 'a-different-secret-of-good-length';

describe('seal / unseal', () => {
	it('round-trips an object', async () => {
		const value = { accessToken: 'at', refreshToken: 'rt', expiresAt: 123 };
		expect(await unseal(await seal(value, SECRET), SECRET)).toEqual(value);
	});

	it('round-trips other JSON shapes', async () => {
		for (const value of ['text', 42, true, null, [1, 2, 3], {}]) {
			expect(await unseal(await seal(value, SECRET), SECRET)).toEqual(value);
		}
	});

	it('does not leak the plaintext into the sealed value', async () => {
		const sealed = await seal({ accessToken: 'super-secret-token' }, SECRET);
		expect(sealed).not.toContain('super-secret-token');
		expect(sealed).not.toContain('accessToken');
	});

	it('produces a cookie-safe string', async () => {
		expect(await seal({ a: 1 }, SECRET)).toMatch(/^[A-Za-z0-9_-]+$/);
	});

	it('uses a fresh IV, so the same value never seals identically', async () => {
		const seals = await Promise.all(
			Array.from({ length: 10 }, () => seal({ same: 'value' }, SECRET))
		);
		expect(new Set(seals).size).toBe(10);
	});
});

describe('unseal rejects anything untrustworthy', () => {
	it('returns null for a missing or empty value', async () => {
		expect(await unseal(undefined, SECRET)).toBeNull();
		expect(await unseal('', SECRET)).toBeNull();
	});

	it('returns null for a different secret', async () => {
		expect(await unseal(await seal({ a: 1 }, SECRET), OTHER)).toBeNull();
	});

	it('returns null for a tampered value instead of decrypting it', async () => {
		const sealed = await seal({ role: 'user' }, SECRET);
		// Flip a character in the middle: in unpadded base64url the final
		// character carries bits that are discarded, so changing *it* need not
		// change the decoded bytes at all.
		const at = Math.floor(sealed.length / 2);
		const flipped = sealed.slice(0, at) + (sealed[at] === 'A' ? 'B' : 'A') + sealed.slice(at + 1);
		expect(flipped).not.toBe(sealed);
		expect(await unseal(flipped, SECRET)).toBeNull();
	});

	it('returns null when the IV is tampered with', async () => {
		const sealed = await seal({ role: 'user' }, SECRET);
		const flipped = (sealed[0] === 'A' ? 'B' : 'A') + sealed.slice(1);
		expect(await unseal(flipped, SECRET)).toBeNull();
	});

	it('returns null for a truncated value', async () => {
		const sealed = await seal({ a: 1 }, SECRET);
		expect(await unseal(sealed.slice(0, 8), SECRET)).toBeNull();
	});

	it('returns null for junk that is not base64url at all', async () => {
		expect(await unseal('!!!not base64!!!', SECRET)).toBeNull();
	});

	it('returns null for a value shorter than the IV', async () => {
		expect(await unseal('AAAA', SECRET)).toBeNull();
	});
});

describe('key derivation', () => {
	it('refuses a secret too short to be one', async () => {
		await expect(seal({ a: 1 }, 'short')).rejects.toBeInstanceOf(SealError);
	});

	it('treats a too-short secret as no session when unsealing', async () => {
		expect(await unseal(await seal({ a: 1 }, SECRET), 'short')).toBeNull();
	});
});
