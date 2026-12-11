import { describe, expect, it } from 'vitest';
import { clientKey, RateLimiter } from './ratelimit';

describe('RateLimiter', () => {
	it('allows requests up to the limit', () => {
		const limiter = new RateLimiter({ limit: 3, windowMs: 1000 });
		expect(limiter.check('a', 0).allowed).toBe(true);
		expect(limiter.check('a', 100).allowed).toBe(true);
		expect(limiter.check('a', 200).allowed).toBe(true);
	});

	it('blocks the request past the limit', () => {
		const limiter = new RateLimiter({ limit: 2, windowMs: 1000 });
		limiter.check('a', 0);
		limiter.check('a', 10);
		const blocked = limiter.check('a', 20);
		expect(blocked.allowed).toBe(false);
		expect(blocked.remaining).toBe(0);
		expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
	});

	it('counts down the remaining budget', () => {
		const limiter = new RateLimiter({ limit: 3, windowMs: 1000 });
		expect(limiter.check('a', 0).remaining).toBe(2);
		expect(limiter.check('a', 1).remaining).toBe(1);
		expect(limiter.check('a', 2).remaining).toBe(0);
	});

	it('lets the window slide', () => {
		const limiter = new RateLimiter({ limit: 1, windowMs: 1000 });
		expect(limiter.check('a', 0).allowed).toBe(true);
		expect(limiter.check('a', 500).allowed).toBe(false);
		expect(limiter.check('a', 1001).allowed).toBe(true);
	});

	it('keeps clients apart', () => {
		const limiter = new RateLimiter({ limit: 1, windowMs: 1000 });
		expect(limiter.check('a', 0).allowed).toBe(true);
		expect(limiter.check('b', 0).allowed).toBe(true);
		expect(limiter.check('a', 0).allowed).toBe(false);
	});

	it('bounds its memory so it cannot be used to exhaust the server', () => {
		const limiter = new RateLimiter({ limit: 5, windowMs: 1000, maxKeys: 10 });
		for (let i = 0; i < 1000; i++) limiter.check(`client-${i}`, i);
		expect(limiter.size).toBeLessThanOrEqual(10);
	});

	it('keeps the most recent clients when evicting', () => {
		const limiter = new RateLimiter({ limit: 1, windowMs: 10_000, maxKeys: 2 });
		limiter.check('old', 0);
		limiter.check('mid', 1);
		limiter.check('new', 2);
		// "old" was evicted, so it is allowed again; "new" is still blocked.
		expect(limiter.check('old', 3).allowed).toBe(true);
		expect(limiter.check('new', 4).allowed).toBe(false);
	});

	it('rejects a nonsensical configuration', () => {
		expect(() => new RateLimiter({ limit: 0, windowMs: 1000 })).toThrow();
		expect(() => new RateLimiter({ limit: 1, windowMs: 0 })).toThrow();
	});
});

describe('clientKey', () => {
	it('takes the first entry of x-forwarded-for', () => {
		const request = new Request('https://example.test', {
			headers: { 'x-forwarded-for': '203.0.113.5, 10.0.0.1' }
		});
		expect(clientKey(request)).toBe('203.0.113.5');
	});

	it('falls back to the socket address', () => {
		const request = new Request('https://example.test');
		expect(clientKey(request, () => '198.51.100.7')).toBe('198.51.100.7');
	});

	it('never throws, even without any source', () => {
		const request = new Request('https://example.test');
		expect(clientKey(request)).toBe('unknown');
		expect(
			clientKey(request, () => {
				throw new Error('not available');
			})
		).toBe('unknown');
	});
});
