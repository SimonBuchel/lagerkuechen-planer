/**
 * Machine-readable failure codes for the eCamp integration.
 *
 * The client modules are meant to be readable (and reusable) outside this app,
 * so they must not carry user-facing prose: a library that throws German
 * sentences cannot be used by a French tool, and a caller cannot branch on a
 * sentence. Every failure therefore carries a stable `code`; turning that into
 * a message the user reads is the application's job
 * ({@link ../../routes/api/ecamp/_messages}).
 */

/** Stable, machine-readable reasons an eCamp call can fail. */
export type EcampErrorCode =
	/** Network failure, DNS, timeout — eCamp was not reached at all. */
	| 'unreachable'
	/** Reached, but a bot-protection layer answered instead of the API. */
	| 'bot_protected'
	/** No valid session, or the token expired. */
	| 'unauthenticated'
	/** Authenticated, but not allowed to see this resource. */
	| 'forbidden'
	/** The resource does not exist. */
	| 'not_found'
	/** eCamp answered, but not in a shape we understand (API changed?). */
	| 'unexpected_response'
	/** The OAuth provider rejected the authorisation or token request. */
	| 'oauth_failed'
	/** The callback did not match the request we started (CSRF / stale tab). */
	| 'oauth_state_mismatch'
	/** eCamp is up but failing. */
	| 'server_error';

/** HTTP status to answer with for each code, when proxying to our own client. */
const STATUS: Record<EcampErrorCode, number> = {
	unreachable: 502,
	bot_protected: 503,
	unauthenticated: 401,
	forbidden: 403,
	not_found: 404,
	unexpected_response: 502,
	oauth_failed: 502,
	oauth_state_mismatch: 400,
	server_error: 502
};

/**
 * A failure from the eCamp integration.
 *
 * `message` is for developers and logs — never show it to a user; map
 * {@link EcampError.code} instead.
 */
export class EcampError extends Error {
	readonly code: EcampErrorCode;
	/** The upstream HTTP status, when there was one. */
	readonly upstreamStatus?: number;

	constructor(code: EcampErrorCode, message: string, upstreamStatus?: number) {
		super(message);
		this.name = 'EcampError';
		this.code = code;
		this.upstreamStatus = upstreamStatus;
	}

	/** The status our own endpoints should answer with. */
	get status(): number {
		return STATUS[this.code];
	}
}

/** Narrows an unknown caught value. */
export function isEcampError(err: unknown): err is EcampError {
	return err instanceof EcampError;
}
