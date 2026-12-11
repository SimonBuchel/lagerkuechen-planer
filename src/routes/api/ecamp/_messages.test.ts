import { describe, expect, it } from 'vitest';
import { messageFor } from './_messages';
import type { EcampErrorCode } from '$lib/ecamp/errors';

const CODES: EcampErrorCode[] = [
	'unreachable',
	'bot_protected',
	'unauthenticated',
	'forbidden',
	'not_found',
	'unexpected_response',
	'oauth_failed',
	'oauth_state_mismatch',
	'server_error'
];

describe('messageFor', () => {
	it.each(['de', 'fr', 'it'])('has a distinct message for every code in %s', (locale) => {
		const messages = CODES.map((code) => messageFor(code, locale));
		expect(messages.every((m) => m.length > 20)).toBe(true);
		expect(new Set(messages).size).toBe(CODES.length);
	});

	it('translates: the same code differs between languages', () => {
		expect(messageFor('unauthenticated', 'de')).not.toBe(messageFor('unauthenticated', 'fr'));
		expect(messageFor('unauthenticated', 'fr')).not.toBe(messageFor('unauthenticated', 'it'));
	});

	it('falls back to German for an unknown locale', () => {
		expect(messageFor('not_found', 'rm')).toBe(messageFor('not_found', 'de'));
		expect(messageFor('not_found')).toBe(messageFor('not_found', 'de'));
	});

	it('never exposes a raw status code or an internal URL', () => {
		for (const locale of ['de', 'fr', 'it']) {
			for (const code of CODES) {
				const message = messageFor(code, locale);
				expect(message).not.toMatch(/\b(40[0-9]|50[0-9])\b/);
				expect(message).not.toMatch(/https?:\/\//);
			}
		}
	});

	it('points at the PDF import where that is the useful next step', () => {
		expect(messageFor('bot_protected', 'de')).toMatch(/PDF/);
		expect(messageFor('bot_protected', 'fr')).toMatch(/PDF/);
		expect(messageFor('bot_protected', 'it')).toMatch(/PDF/);
	});
});
