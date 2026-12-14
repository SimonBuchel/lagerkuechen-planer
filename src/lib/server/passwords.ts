/**
 * Password hashing and strength (Phase 5).
 *
 * scrypt from `node:crypto` rather than argon2 or bcrypt: it is memory-hard,
 * it is in the standard library, and a native dependency is one more thing
 * that can fail to build on a serverless runtime. The parameters below are
 * the ones OWASP gives for scrypt.
 *
 * A stored hash carries its own parameters, so raising the cost later does
 * not invalidate anybody's password — `needsRehash` says when to upgrade one
 * quietly at the next sign-in.
 */

import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

/**
 * `promisify(scrypt)` drops the options overload, so the wrapper is written
 * out: without the options there is no way to pass N, r, p or maxmem.
 */
function scryptAsync(
	password: string,
	salt: Buffer,
	keyLength: number,
	options: ScryptOptions
): Promise<Buffer> {
	return new Promise((resolve, reject) => {
		scrypt(password, salt, keyLength, options, (error, key) =>
			error ? reject(error) : resolve(key)
		);
	});
}

/**
 * OWASP's scrypt baseline: N=2^17, r=8, p=1, 64-byte output.
 *
 * `maxmem` has to be raised explicitly — Node's 32 MB default is below what
 * N=2^17 needs (roughly 128 · N · r = 134 MB), and scrypt simply throws
 * without it.
 */
const PARAMS = { N: 2 ** 17, r: 8, p: 1, keyLength: 64, maxmem: 256 * 1024 * 1024 };

/** Hashes look like `scrypt$N$r$p$salt$key`, all base64url. */
const PREFIX = 'scrypt';

/**
 * The shortest password accepted.
 *
 * Length beats composition rules: forcing a symbol and a digit produces
 * `Passwort1!`, which is worse than a long phrase. NIST dropped composition
 * requirements for the same reason.
 */
export const MIN_PASSWORD_LENGTH = 10;

/** Longer than this is refused, so a huge input cannot be used to burn CPU. */
export const MAX_PASSWORD_LENGTH = 200;

export type PasswordProblem = 'too-short' | 'too-long' | 'too-common';

/**
 * Passwords that are refused outright.
 *
 * A short list of what people actually type when told "at least ten
 * characters", not a breach corpus — that belongs behind an API this app
 * does not need. German and English, since the app is both.
 */
const REFUSED = new Set([
	'passwort123',
	'password123',
	'passwort1234',
	'password1234',
	'1234567890',
	'12345678901',
	'qwertzuiop',
	'qwertyuiop',
	'lagerkueche',
	'lagerküche',
	'pfadi12345',
	'adminadmin',
	'letmeinnow'
]);

/** What is wrong with a password, or `null` when nothing is. */
export function checkPassword(password: string): PasswordProblem | null {
	if (password.length < MIN_PASSWORD_LENGTH) return 'too-short';
	if (password.length > MAX_PASSWORD_LENGTH) return 'too-long';
	if (REFUSED.has(password.toLowerCase())) return 'too-common';
	return null;
}

/** A message for a problem, in German, that says what to do. */
export function passwordMessage(problem: PasswordProblem): string {
	switch (problem) {
		case 'too-short':
			return `Das Passwort braucht mindestens ${MIN_PASSWORD_LENGTH} Zeichen. Ein Satz ist einfacher zu merken als ein kurzes Kryptisches.`;
		case 'too-long':
			return `Das Passwort darf höchstens ${MAX_PASSWORD_LENGTH} Zeichen haben.`;
		case 'too-common':
			return 'Dieses Passwort wird zu häufig verwendet. Nimm etwas, das nur du schreiben würdest.';
	}
}

function b64(buffer: Buffer): string {
	return buffer.toString('base64url');
}

/** Hashes a password with a fresh random salt. */
export async function hashPassword(password: string): Promise<string> {
	const salt = randomBytes(16);
	const key = await scryptAsync(password.normalize('NFKC'), salt, PARAMS.keyLength, {
		N: PARAMS.N,
		r: PARAMS.r,
		p: PARAMS.p,
		maxmem: PARAMS.maxmem
	});
	return [PREFIX, PARAMS.N, PARAMS.r, PARAMS.p, b64(salt), b64(key)].join('$');
}

/** A stored hash, taken apart. */
interface Parsed {
	N: number;
	r: number;
	p: number;
	salt: Buffer;
	key: Buffer;
}

function parse(stored: string): Parsed | null {
	const parts = stored.split('$');
	if (parts.length !== 6 || parts[0] !== PREFIX) return null;
	const [, n, r, p, salt, key] = parts;
	const parsed = {
		N: Number(n),
		r: Number(r),
		p: Number(p),
		salt: Buffer.from(salt, 'base64url'),
		key: Buffer.from(key, 'base64url')
	};
	const sane =
		Number.isInteger(parsed.N) &&
		parsed.N > 1 &&
		// A hash claiming an absurd cost would hang the request rather than
		// fail it, which is a denial of service with extra steps.
		parsed.N <= 2 ** 20 &&
		Number.isInteger(parsed.r) &&
		parsed.r > 0 &&
		parsed.r <= 32 &&
		Number.isInteger(parsed.p) &&
		parsed.p > 0 &&
		parsed.p <= 16 &&
		parsed.salt.length >= 8 &&
		parsed.key.length >= 16;
	return sane ? parsed : null;
}

/**
 * Whether `password` matches `stored`.
 *
 * Never throws and never distinguishes "wrong password" from "unreadable
 * hash": both are false, because the caller must say the same thing either
 * way.
 */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
	if (password.length > MAX_PASSWORD_LENGTH) return false;
	const parsed = parse(stored);
	if (!parsed) return false;
	try {
		const key = await scryptAsync(password.normalize('NFKC'), parsed.salt, parsed.key.length, {
			N: parsed.N,
			r: parsed.r,
			p: parsed.p,
			maxmem: PARAMS.maxmem
		});
		return key.length === parsed.key.length && timingSafeEqual(key, parsed.key);
	} catch {
		return false;
	}
}

/** Whether a hash was made with weaker parameters than today's. */
export function needsRehash(stored: string): boolean {
	const parsed = parse(stored);
	if (!parsed) return true;
	return parsed.N < PARAMS.N || parsed.r < PARAMS.r || parsed.p < PARAMS.p;
}
