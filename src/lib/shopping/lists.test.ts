import { describe, expect, it } from 'vitest';
import {
	anyAssigned,
	assign,
	customListId,
	groupByList,
	listOf,
	memberListId,
	pruneAssignments,
	sanitizeAssignments,
	sanitizeLists,
	UNASSIGNED_LABEL,
	type ListOption
} from './lists';

const ANNA = memberListId('acc-1');
const DRINKS = customListId('l1');

const OPTIONS: ListOption[] = [
	{ id: ANNA, label: 'Anna' },
	{ id: DRINKS, label: 'Getränke' }
];

const items = [{ name: 'Äpfel' }, { name: 'Cola' }, { name: 'Brot' }];

describe('assign', () => {
	it('puts an item on a list and takes it off again', () => {
		const one = assign(new Map(), 'Äpfel', ANNA);
		expect(listOf(one, 'Äpfel')).toBe(ANNA);
		expect(listOf(assign(one, 'Äpfel', null), 'Äpfel')).toBeNull();
	});

	it('matches the name the way people type it', () => {
		const one = assign(new Map(), '  Äpfel ', ANNA);
		expect(listOf(one, 'äpfel')).toBe(ANNA);
	});

	it('leaves the original untouched', () => {
		const before = new Map();
		assign(before, 'Äpfel', ANNA);
		expect(before.size).toBe(0);
	});

	it('ignores a nameless item', () => {
		expect(assign(new Map(), '   ', ANNA).size).toBe(0);
	});
});

describe('groupByList', () => {
	it('keeps the plain list last and always present', () => {
		const groups = groupByList(items, new Map(), OPTIONS);
		expect(groups).toHaveLength(1);
		expect(groups[0].id).toBeNull();
		expect(groups[0].label).toBe(UNASSIGNED_LABEL);
		expect(groups[0].items.map((i) => i.name)).toEqual(['Äpfel', 'Cola', 'Brot']);
	});

	it('gives a heading only to lists that hold something', () => {
		let a = assign(new Map(), 'Cola', DRINKS);
		a = assign(a, 'Äpfel', ANNA);
		const groups = groupByList(items, a, OPTIONS);
		expect(groups.map((g) => g.label)).toEqual(['Anna', 'Getränke', UNASSIGNED_LABEL]);
		expect(groups[0].items.map((i) => i.name)).toEqual(['Äpfel']);
		expect(groups[2].items.map((i) => i.name)).toEqual(['Brot']);
	});

	it('keeps an item out of sight of a list that was deleted', () => {
		const a = assign(new Map(), 'Cola', customListId('gone'));
		const groups = groupByList(items, a, OPTIONS);
		// Nothing is lost: it is simply not on anybody's list any more.
		expect(groups).toHaveLength(1);
		expect(groups[0].items.map((i) => i.name)).toEqual(['Äpfel', 'Brot']);
	});
});

describe('pruneAssignments', () => {
	it('drops the entries whose list is gone and counts them', () => {
		let a = assign(new Map(), 'Cola', DRINKS);
		a = assign(a, 'Äpfel', customListId('gone'));
		const result = pruneAssignments(a, [ANNA, DRINKS]);
		expect(result.removed).toBe(1);
		expect([...result.assignments.keys()]).toEqual(['cola']);
	});
});

describe('anyAssigned', () => {
	it('is false until something is handed out', () => {
		expect(anyAssigned(new Map())).toBe(false);
		expect(anyAssigned(assign(new Map(), 'Cola', DRINKS))).toBe(true);
	});
});

describe('sanitizeLists', () => {
	it('keeps well-formed lists and drops the rest', () => {
		expect(
			sanitizeLists([
				{ id: 'a', name: ' Getränke ' },
				{ id: 'a', name: 'Doppelt' },
				{ id: '', name: 'Ohne id' },
				{ id: 'b', name: '   ' },
				'quatsch',
				null
			])
		).toEqual([{ id: 'a', name: 'Getränke' }]);
	});

	it('survives anything at all', () => {
		expect(sanitizeLists(null)).toEqual([]);
		expect(sanitizeLists('x')).toEqual([]);
	});
});

describe('sanitizeAssignments', () => {
	it('reads back the pairs it is stored as', () => {
		const read = sanitizeAssignments([
			['Äpfel', ANNA],
			['Cola', DRINKS],
			['nur-eins'],
			[1, 2],
			['leer', '']
		]);
		expect([...read]).toEqual([
			['äpfel', ANNA],
			['cola', DRINKS]
		]);
	});

	it('survives anything at all', () => {
		expect(sanitizeAssignments(undefined).size).toBe(0);
	});
});
