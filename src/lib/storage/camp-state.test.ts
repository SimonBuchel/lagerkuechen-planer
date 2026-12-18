import { describe, expect, it } from 'vitest';
import {
	CAMP_STATE_VERSION,
	STATE_LIMITS,
	isIsoDate,
	readCampMeta,
	sanitizeCampState
} from './camp-state';

describe('sanitizeCampState', () => {
	it('repairs nothing into a usable state', () => {
		for (const nonsense of [null, undefined, 42, 'x', [], true]) {
			const state = sanitizeCampState(nonsense);
			expect(state.version).toBe(CAMP_STATE_VERSION);
			expect(state.context.groups.length).toBeGreaterThan(0);
			expect(state.checked).toEqual([]);
		}
	});

	it('keeps the programme and the plan as they are', () => {
		const program = { days: [{ index: 0 }] };
		const plan = { days: [{ slots: { zmorge: 'r1' } }] };
		const state = sanitizeCampState({ program, plan });
		expect(state.program).toEqual(program);
		expect(state.plan).toEqual(plan);
	});

	it('runs the context through the same repair the browser uses', () => {
		const state = sanitizeCampState({
			context: { groups: [{ role: 'teilnehmende', ageBand: '11-14', count: 999_999 }] }
		});
		// The shared limit caps it rather than letting it through.
		expect(state.context.groups[0].count).toBeLessThanOrEqual(2000);
	});

	it('drops non-string entries from the tick list', () => {
		const state = sanitizeCampState({ checked: ['a', 1, null, 'b', {}] });
		expect(state.checked).toEqual(['a', 'b']);
	});

	it('caps how many ticks one camp can carry', () => {
		const state = sanitizeCampState({ checked: Array.from({ length: 9000 }, (_, i) => `x${i}`) });
		expect(state.checked).toHaveLength(5000);
	});

	it('always stamps the current version, even over an older one', () => {
		expect(sanitizeCampState({ version: 0 }).version).toBe(CAMP_STATE_VERSION);
		expect(sanitizeCampState({ version: 'nonsense' }).version).toBe(CAMP_STATE_VERSION);
	});
});

describe('isIsoDate', () => {
	it('accepts a real date', () => {
		expect(isIsoDate('2026-07-01')).toBe(true);
		expect(isIsoDate('2028-02-29')).toBe(true);
	});

	it('rejects a date that does not exist', () => {
		// Date would roll 2027-02-29 forward to 1 March; the round trip catches it.
		expect(isIsoDate('2027-02-29')).toBe(false);
		expect(isIsoDate('2026-13-01')).toBe(false);
		expect(isIsoDate('2026-00-10')).toBe(false);
	});

	it('rejects anything that is not the plain form', () => {
		for (const bad of ['2026-7-1', '01.07.2026', '2026-07-01T00:00:00Z', '', null, 20260701]) {
			expect(isIsoDate(bad)).toBe(false);
		}
	});
});

describe('readCampMeta', () => {
	const valid = {
		name: 'Sommerlager Flims',
		place: 'Flims',
		startDate: '2026-07-11',
		endDate: '2026-07-25'
	};

	it('accepts a well-formed camp', () => {
		const result = readCampMeta(valid);
		expect(result).toEqual({ ok: true, value: valid });
	});

	it('trims the name and treats an empty place as none', () => {
		const result = readCampMeta({ ...valid, name: '  Lager  ', place: '   ' });
		expect(result.ok && result.value.name).toBe('Lager');
		expect(result.ok && result.value.place).toBeNull();
	});

	it('refuses a camp without a name rather than inventing one', () => {
		expect(readCampMeta({ ...valid, name: '' }).ok).toBe(false);
		expect(readCampMeta({ ...valid, name: 42 }).ok).toBe(false);
	});

	it('refuses a malformed date instead of guessing it', () => {
		expect(readCampMeta({ ...valid, startDate: '11.07.2026' }).ok).toBe(false);
		expect(readCampMeta({ ...valid, endDate: null }).ok).toBe(false);
	});

	it('refuses a camp that ends before it starts', () => {
		const result = readCampMeta({ ...valid, startDate: '2026-07-25', endDate: '2026-07-11' });
		expect(result.ok).toBe(false);
		if (!result.ok) expect(result.error).toContain('enden');
	});

	it('accepts a single-day camp', () => {
		expect(readCampMeta({ ...valid, startDate: '2026-07-11', endDate: '2026-07-11' }).ok).toBe(
			true
		);
	});

	it('refuses an implausibly long camp', () => {
		const result = readCampMeta({ ...valid, startDate: '2026-01-01', endDate: '2027-01-01' });
		expect(result.ok).toBe(false);
	});

	it('caps an over-long name instead of refusing it', () => {
		const result = readCampMeta({ ...valid, name: 'L'.repeat(500) });
		expect(result.ok && result.value.name).toHaveLength(STATE_LIMITS.nameLength);
	});

	it('refuses a payload that is not an object at all', () => {
		expect(readCampMeta(null).ok).toBe(false);
		expect(readCampMeta('Lager').ok).toBe(false);
	});
});

describe('sanitizeCampState — the shopping page’s own state', () => {
	it('keeps well-formed lists and assignments', () => {
		const state = sanitizeCampState({
			sources: ['bouillon', 'salz', 7],
			lists: [{ id: 'l1', name: ' Getränke ' }, { id: '', name: 'ohne id' }, 'quatsch'],
			assignments: [['äpfel', 'member:a1'], ['nur-eins'], ['leer', '  ']]
		});
		expect(state.sources).toEqual(['bouillon', 'salz']);
		expect(state.lists).toEqual([{ id: 'l1', name: 'Getränke' }]);
		expect(state.assignments).toEqual([['äpfel', 'member:a1']]);
	});

	it('gives a camp saved before they existed empty ones', () => {
		const state = sanitizeCampState({ program: null });
		expect(state.sources).toEqual([]);
		expect(state.lists).toEqual([]);
		expect(state.assignments).toEqual([]);
	});
});
