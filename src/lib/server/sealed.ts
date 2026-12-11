/**
 * Authenticated encryption for cookie payloads (AES-256-GCM).
 *
 * A cookie that carries an access token for somebody else's service must not
 * be readable, and must not be forgeable. `httpOnly` keeps it away from page
 * scripts, but it is still stored on disk, sent with every request and visible
 * to anything that can read the browser profile — base64 is encoding, not
 * protection.
 *
 * GCM gives both properties at once: the value cannot be read without the key,
 * and any modification fails the authentication tag instead of decrypting to
 * something attacker-chosen. A tampered cookie therefore reads as "no
 * session", never as "a different session".
 *
 * The key is derived from `AUTH_SECRET`, so rotating that secret invalidates
 * every sealed value — which is the correct behaviour for a secret rotation.
 */

const ALGORITHM = 'AES-GCM';
/** 96 bits is the nonce size GCM is specified for. */
const IV_BYTES = 12;

/** Raised when a value cannot be unsealed. Never carries the payload. */
export class SealError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'SealError';
	}
}

function toBase64Url(bytes: Uint8Array): string {
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array {
	const padded = value.replace(/-/g, '+').replace(/_/g, '/');
	const binary = atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, '='));
	return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

/**
 * Derives the AES key from the configured secret.
 *
 * SHA-256 of the secret, not a password-hashing function: `AUTH_SECRET` is a
 * high-entropy machine secret, not a human password, so there is nothing for a
 * slow KDF to defend against here.
 */
async function deriveKey(secret: string): Promise<CryptoKey> {
	if (secret.length < 16) {
		throw new SealError('AUTH_SECRET is too short to derive a key from (need 16+ characters).');
	}
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
	return crypto.subtle.importKey('raw', digest, ALGORITHM, false, ['encrypt', 'decrypt']);
}

/**
 * Encrypts a JSON-serialisable value into a cookie-safe string.
 *
 * A fresh random IV per call, prefixed to the ciphertext — reusing an IV under
 * the same key breaks GCM completely.
 */
export async function seal(value: unknown, secret: string): Promise<string> {
	const key = await deriveKey(secret);
	const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
	const plaintext = new TextEncoder().encode(JSON.stringify(value));
	const ciphertext = new Uint8Array(
		await crypto.subtle.encrypt({ name: ALGORITHM, iv }, key, plaintext)
	);
	const packed = new Uint8Array(iv.length + ciphertext.length);
	packed.set(iv);
	packed.set(ciphertext, iv.length);
	return toBase64Url(packed);
}

/**
 * Reverses {@link seal}.
 *
 * @returns the value, or `null` for anything that is not an intact seal made
 *   with this secret — missing, truncated, tampered with, or from before a
 *   secret rotation. Callers treat all of those the same way: no session.
 */
export async function unseal<T = unknown>(
	packed: string | undefined,
	secret: string
): Promise<T | null> {
	if (!packed) return null;
	try {
		const key = await deriveKey(secret);
		const bytes = fromBase64Url(packed);
		if (bytes.length <= IV_BYTES) return null;
		const plaintext = await crypto.subtle.decrypt(
			{ name: ALGORITHM, iv: bytes.slice(0, IV_BYTES) },
			key,
			bytes.slice(IV_BYTES)
		);
		return JSON.parse(new TextDecoder().decode(plaintext)) as T;
	} catch {
		return null;
	}
}
