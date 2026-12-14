import { describe, expect, it } from 'vitest';
import { TEAM_LIMITS, initialsOf, newMemberId, sanitizeTeam } from './team';

describe('initialsOf', () => {
	it('takes the first letter of two words', () => {
		expect(initialsOf('Grosses Chisel')).toBe('GC');
	});

	it('takes two letters of a single word', () => {
		expect(initialsOf('Chisel')).toBe('CH');
	});

	it('has something to show for an empty label', () => {
		expect(initialsOf('   ')).toBe('?');
	});
});

describe('sanitizeTeam', () => {
	it('returns an empty team for anything that is not a list', () => {
		expect(sanitizeTeam(undefined)).toEqual([]);
		expect(sanitizeTeam({ id: 'a' })).toEqual([]);
	});

	it('keeps well-formed members and trims the label', () => {
		expect(sanitizeTeam([{ id: 'a', label: '  Chisel ' }])).toEqual([{ id: 'a', label: 'Chisel' }]);
	});

	it('drops members without a label: a blank row names nobody', () => {
		expect(sanitizeTeam([{ id: 'a', label: '' }, { id: 'b' }])).toEqual([]);
	});

	it('drops a duplicate id, which would make two rows one person', () => {
		const team = sanitizeTeam([
			{ id: 'a', label: 'Chisel' },
			{ id: 'a', label: 'Flink' }
		]);
		expect(team).toHaveLength(1);
	});

	it('caps the label and the team size', () => {
		expect(sanitizeTeam([{ id: 'a', label: 'x'.repeat(100) }])[0].label).toHaveLength(
			TEAM_LIMITS.labelLength
		);
		const many = Array.from({ length: 80 }, (_, i) => ({ id: `m${i}`, label: `KT-${i}` }));
		expect(sanitizeTeam(many)).toHaveLength(TEAM_LIMITS.members);
	});
});

describe('newMemberId', () => {
	it('gives a different id each time', () => {
		expect(newMemberId()).not.toBe(newMemberId());
	});
});
