/**
 * A small in-memory rate limiter for the public API routes.
 *
 * Why this exists: `/api/parse` runs a PDF through pdf.js and `/api/ai-plan`
 * spends money on a model call. Without a limit, a single client can exhaust
 * CPU time or the API budget.
 *
 * Scope and honesty about the limits: the counters live in the memory of one
 * serverless instance, so the effective limit across a scaled-out deployment is
 * `limit × instances`. That is enough to stop casual abuse and runaway scripts;
 * it is not a defence against a distributed attack, which needs a shared store
 * (Redis/Upstash) or an edge rule. The memory is bounded (see `maxKeys`) so the
 * limiter itself can never become the denial-of-service vector.
 */

export interface RateLimitResult {
	allowed: boolean;
	/** Requests still available in the current window. */
	remaining: number;
	/** Seconds until the next request would be allowed; 0 when allowed. */
	retryAfterSeconds: number;
}

export interface RateLimiterOptions {
	/** Requests allowed per window. */
	limit: number;
	/** Length of the sliding window in milliseconds. */
	windowMs: number;
	/**
	 * Maximum number of distinct clients tracked at once. When exceeded, the
	 * least recently seen entries are dropped, so memory stays bounded.
	 */
	maxKeys?: number;
}

const DEFAULT_MAX_KEYS = 10_000;

export class RateLimiter {
	readonly #limit: number;
	readonly #windowMs: number;
	readonly #maxKeys: number;
	/** key -> timestamps (ms) of the requests inside the current window. */
	readonly #hits = new Map<string, number[]>();

	constructor({ limit, windowMs, maxKeys = DEFAULT_MAX_KEYS }: RateLimiterOptions) {
		if (limit < 1) throw new Error('rate limit must be at least 1');
		if (windowMs < 1) throw new Error('rate limit window must be positive');
		this.#limit = limit;
		this.#windowMs = windowMs;
		this.#maxKeys = maxKeys;
	}

	/** Records a request for `key` and says whether it may proceed. */
	check(key: string, now: number = Date.now()): RateLimitResult {
		const windowStart = now - this.#windowMs;
		const recent = (this.#hits.get(key) ?? []).filter((at) => at > windowStart);

		if (recent.length >= this.#limit) {
			this.#remember(key, recent);
			const oldest = recent[0];
			return {
				allowed: false,
				remaining: 0,
				retryAfterSeconds: Math.max(1, Math.ceil((oldest + this.#windowMs - now) / 1000))
			};
		}

		recent.push(now);
		this.#remember(key, recent);
		return { allowed: true, remaining: this.#limit - recent.length, retryAfterSeconds: 0 };
	}

	/** Number of clients currently tracked (for tests and diagnostics). */
	get size(): number {
		return this.#hits.size;
	}

	/**
	 * Stores the key as the most recently used one and evicts the oldest entries
	 * once the table grows past `maxKeys`. `Map` keeps insertion order, so
	 * deleting before setting turns it into an LRU.
	 */
	#remember(key: string, timestamps: number[]): void {
		this.#hits.delete(key);
		this.#hits.set(key, timestamps);
		if (this.#hits.size <= this.#maxKeys) return;
		const overflow = this.#hits.size - this.#maxKeys;
		const oldest = [...this.#hits.keys()].slice(0, overflow);
		for (const stale of oldest) this.#hits.delete(stale);
	}
}

/**
 * Identifies the calling client for rate-limiting purposes.
 *
 * `x-forwarded-for` is attacker-controlled in general, but on Vercel the proxy
 * rewrites it, so the **first** entry is the real client. Falling back to a
 * constant means an unknown client shares one bucket with all other unknowns —
 * deliberately strict rather than unlimited.
 */
export function clientKey(request: Request, getClientAddress?: () => string): string {
	const forwarded = request.headers.get('x-forwarded-for');
	const first = forwarded?.split(',')[0]?.trim();
	if (first) return first;
	try {
		return getClientAddress?.() ?? 'unknown';
	} catch {
		return 'unknown';
	}
}
