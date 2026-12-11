/**
 * Small server-side security helpers shared by the API routes.
 */

import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Compares two secrets without leaking their contents through timing.
 *
 * The values are hashed first so that strings of different length can still be
 * compared in constant time — `timingSafeEqual` throws on a length mismatch,
 * and bailing out early would reveal the secret's length.
 */
export function timingSafeCompare(a: string, b: string): boolean {
	const digest = (value: string): Buffer => createHash('sha256').update(value, 'utf8').digest();
	return timingSafeEqual(digest(a), digest(b));
}

/** `%PDF-` — the magic bytes every PDF starts with. */
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d];

/**
 * True when the bytes begin with a PDF header.
 *
 * Cheap defence in depth: it rejects an obviously wrong upload before pdf.js
 * ever looks at it. It is a sanity check, not a guarantee — the parser still
 * has to survive a malformed PDF.
 */
export function looksLikePdf(bytes: Uint8Array): boolean {
	if (bytes.length < PDF_MAGIC.length) return false;
	return PDF_MAGIC.every((byte, index) => bytes[index] === byte);
}
