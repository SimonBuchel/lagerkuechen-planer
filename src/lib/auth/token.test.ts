import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { signMagicToken, verifyMagicToken } from './token';

const SECRET = 'test-secret-do-not-use-in-prod';
const now = new Date('2026-05-01T10:00:00Z');

describe('magic-link token', () => {
	it('round-trips a valid token and lower-cases the email', () => {
		const token = signMagicToken('Anna@Example.CH', SECRET, 900, now);
		const result = verifyMagicToken(token, SECRET, now);
		expect(result).toEqual({ valid: true, email: 'anna@example.ch' });
	});

	it('rejects a tampered payload', () => {
		const token = signMagicToken('anna@example.ch', SECRET, 900, now);
		const tampered = token.replace(/^./, (c) => (c === 'a' ? 'b' : 'a'));
		expect(verifyMagicToken(tampered, SECRET, now).valid).toBe(false);
	});

	it('rejects a wrong secret', () => {
		const token = signMagicToken('anna@example.ch', SECRET, 900, now);
		const r = verifyMagicToken(token, 'other-secret', now);
		expect(r).toMatchObject({ valid: false, reason: 'bad-signature' });
	});

	it('rejects an expired token', () => {
		const token = signMagicToken('anna@example.ch', SECRET, 900, now);
		const later = new Date(now.getTime() + 1000 * 1000);
		expect(verifyMagicToken(token, SECRET, later)).toMatchObject({
			valid: false,
			reason: 'expired'
		});
	});

	it('rejects a malformed token', () => {
		expect(verifyMagicToken('not-a-token', SECRET, now)).toMatchObject({
			valid: false,
			reason: 'malformed'
		});
	});
});

describe('challenge ids', () => {
	const secret = 'test-secret-at-least-16-chars';

	it('carries a challenge id through a round trip', () => {
		const token = signMagicToken('a@b.ch', secret, 900, new Date(), 'challenge-1');
		const result = verifyMagicToken(token, secret);
		expect(result).toEqual({ valid: true, email: 'a@b.ch', challengeId: 'challenge-1' });
	});

	it('omits the id when none was given, rather than storing undefined', () => {
		const token = signMagicToken('a@b.ch', secret);
		const result = verifyMagicToken(token, secret);
		expect(result.valid).toBe(true);
		if (result.valid) expect(result.challengeId).toBeUndefined();
	});

	it('does not let the id be swapped without breaking the signature', () => {
		const token = signMagicToken('a@b.ch', secret, 900, new Date(), 'challenge-1');
		const [payload, signature] = token.split('.');
		const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
		decoded.cid = 'challenge-2';
		const forged = Buffer.from(JSON.stringify(decoded), 'utf8').toString('base64url');
		expect(verifyMagicToken(`${forged}.${signature}`, secret)).toEqual({
			valid: false,
			reason: 'bad-signature'
		});
	});

	it('rejects a payload whose id is not a string', () => {
		// Signed properly, so only the type check can catch it.
		const payload = Buffer.from(
			JSON.stringify({ email: 'a@b.ch', exp: 2 ** 31, cid: 42 }),
			'utf8'
		).toString('base64url');
		const token = signMagicToken('a@b.ch', secret, 900, new Date(), 'x');
		const good = verifyMagicToken(token, secret);
		expect(good.valid).toBe(true);
		// Re-sign the bad payload with the same secret.
		const signature = createHmac('sha256', secret).update(payload).digest('base64url');
		expect(verifyMagicToken(`${payload}.${signature}`, secret)).toEqual({
			valid: false,
			reason: 'malformed'
		});
	});
});
