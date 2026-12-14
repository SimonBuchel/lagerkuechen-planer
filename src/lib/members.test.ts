import { describe, expect, it } from 'vitest';
import { initialsOf, memberLabel } from './members';

describe('memberLabel', () => {
	it('prefers the Pfadiname', () => {
		expect(memberLabel({ email: 'a@b.ch', displayName: 'Chisel' })).toBe('Chisel');
	});

	it('falls back to the part before the @, not the whole address', () => {
		expect(memberLabel({ email: 'chisel@verein.ch', displayName: null })).toBe('chisel');
	});

	it('treats a blank display name as none', () => {
		expect(memberLabel({ email: 'chisel@verein.ch', displayName: '  ' })).toBe('chisel');
	});

	it('still answers for an address with no local part', () => {
		expect(memberLabel({ email: '@verein.ch', displayName: null })).toBe('@verein.ch');
	});
});

describe('initialsOf', () => {
	it('takes one letter from each of two words', () => {
		expect(initialsOf('Grosses Chisel')).toBe('GC');
	});

	it('splits an address local part on its separators', () => {
		expect(initialsOf('anna.meier')).toBe('AM');
		expect(initialsOf('anna_meier')).toBe('AM');
	});

	it('takes two letters of a single word', () => {
		expect(initialsOf('Chisel')).toBe('CH');
	});

	it('has something to show for nothing', () => {
		expect(initialsOf('   ')).toBe('?');
	});
});
