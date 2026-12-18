import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMES, axisFor, formatMinute, placeDay, resolveTime, slotAtMinute } from './grid';

describe('formatMinute', () => {
	it('formats a time', () => {
		expect(formatMinute(0)).toBe('00:00');
		expect(formatMinute(450)).toBe('07:30');
		expect(formatMinute(1439)).toBe('23:59');
	});

	it('clamps rather than producing "24:30" or a negative hour', () => {
		expect(formatMinute(2000)).toBe('23:59');
		expect(formatMinute(-60)).toBe('00:00');
	});
});

describe('resolveTime', () => {
	it('uses the programme when it has the meal', () => {
		expect(resolveTime('znacht', { start: '18:00', end: '19:15' })).toEqual({
			from: 18 * 60,
			to: 19 * 60 + 15
		});
	});

	it('falls back to the usual time for the slot', () => {
		const expected = DEFAULT_TIMES.zmorge;
		expect(resolveTime('zmorge', null)).toEqual({
			from: Number(expected.start.slice(0, 2)) * 60 + Number(expected.start.slice(3)),
			to: Number(expected.end.slice(0, 2)) * 60 + Number(expected.end.slice(3))
		});
	});

	it('fills in a missing end rather than drawing nothing', () => {
		const placed = resolveTime('zmittag', { start: '12:30', end: null });
		expect(placed.from).toBe(12 * 60 + 30);
		expect(placed.to).toBeGreaterThan(placed.from);
	});

	it('never produces a block of negative or zero height', () => {
		// An end before the start: a bad programme, or a meal past midnight.
		const placed = resolveTime('znacht', { start: '23:00', end: '01:00' });
		expect(placed.to).toBeGreaterThan(placed.from);
	});

	it('gives a one-minute meal a readable height', () => {
		const placed = resolveTime('snack', { start: '21:00', end: '21:01' });
		expect(placed.to - placed.from).toBeGreaterThanOrEqual(30);
	});

	it('has a default for every slot', () => {
		for (const slot of Object.keys(DEFAULT_TIMES) as (keyof typeof DEFAULT_TIMES)[]) {
			const placed = resolveTime(slot, null);
			expect(placed.to).toBeGreaterThan(placed.from);
		}
	});
});

describe('axisFor', () => {
	it('covers a normal camp day', () => {
		const axis = axisFor([{ from: 7 * 60 + 30, to: 8 * 60 + 15 }]);
		expect(axis.fromMinute).toBeLessThanOrEqual(7 * 60);
		expect(axis.toMinute).toBeGreaterThanOrEqual(22 * 60);
	});

	it('stretches for an early or a very late meal', () => {
		const axis = axisFor([
			{ from: 4 * 60, to: 5 * 60 },
			{ from: 23 * 60, to: 23 * 60 + 59 }
		]);
		expect(axis.fromMinute).toBe(4 * 60);
		expect(axis.toMinute).toBe(24 * 60);
	});

	it('always lands on whole hours', () => {
		const axis = axisFor([{ from: 7 * 60 + 23, to: 8 * 60 + 41 }]);
		expect(axis.fromMinute % 60).toBe(0);
		expect(axis.toMinute % 60).toBe(0);
	});

	it('gives an empty plan a usable window instead of nothing', () => {
		const axis = axisFor([]);
		expect(axis.toMinute).toBeGreaterThan(axis.fromMinute);
		expect(axis.hours.length).toBeGreaterThan(8);
	});

	it('labels every hour from first to last', () => {
		const axis = axisFor([]);
		expect(axis.hours[0]).toBe(axis.fromMinute / 60);
		expect(axis.hours[axis.hours.length - 1]).toBe(axis.toMinute / 60);
	});
});

describe('placeDay', () => {
	const axis = axisFor([]);

	it('places meals relative to the top of the grid', () => {
		const [first] = placeDay([{ slot: 'zmorge', time: { start: '07:30', end: '08:15' } }], axis);
		expect(first.offset).toBe(7 * 60 + 30 - axis.fromMinute);
		expect(first.duration).toBe(45);
		expect(first.label).toBe('07:30 – 08:15');
	});

	it('returns meals in the order they are served', () => {
		const placed = placeDay(
			[
				{ slot: 'znacht', time: { start: '18:30', end: '19:30' } },
				{ slot: 'zmorge', time: { start: '07:30', end: '08:15' } },
				{ slot: 'zmittag', time: { start: '12:00', end: '13:00' } }
			],
			axis
		);
		expect(placed.map((m) => m.slot)).toEqual(['zmorge', 'zmittag', 'znacht']);
	});

	it('handles a day with no meals', () => {
		expect(placeDay([], axis)).toEqual([]);
	});

	it('never places a meal above the grid', () => {
		const tight = axisFor([{ from: 6 * 60, to: 22 * 60 }]);
		for (const meal of placeDay([{ slot: 'zmorge', time: null }], tight)) {
			expect(meal.offset).toBeGreaterThanOrEqual(0);
		}
	});
});

describe('slotAtMinute', () => {
	const at = (clock: string) => {
		const [h, m] = clock.split(':').map(Number);
		return slotAtMinute(h * 60 + m);
	};

	it('returns the slot whose usual band contains the time', () => {
		expect(at('07:45')).toBe('zmorge');
		expect(at('12:30')).toBe('zmittag');
		expect(at('15:40')).toBe('zvieri');
		expect(at('19:00')).toBe('znacht');
		expect(at('21:10')).toBe('snack');
	});

	it('falls to the nearer band between two meals', () => {
		// 10:00 is 1h45 after breakfast ends and 2h before lunch starts.
		expect(at('10:00')).toBe('zmorge');
		expect(at('11:00')).toBe('zmittag');
	});

	it('never leaves a drop without a slot, however early or late', () => {
		expect(at('00:10')).toBe('zmorge');
		expect(at('23:50')).toBe('mitternachtssnack');
	});
});

describe('resolveTime with a time the kitchen set', () => {
	it('puts the meal where it was dragged, whatever the slot usually means', () => {
		const t = resolveTime('zmittag', null, { from: '09:15', to: '10:00' });
		expect(t.from).toBe(9 * 60 + 15);
		expect(t.to).toBe(10 * 60);
	});

	it('keeps the usual length when only a start was set', () => {
		const t = resolveTime('zmittag', null, { from: '09:15', to: null });
		expect(t.to - t.from).toBe(60);
	});

	it('wins over the time the programme gave', () => {
		const t = resolveTime('zmittag', { start: '12:00', end: '13:00' }, { from: '14:00', to: null });
		expect(t.from).toBe(14 * 60);
	});

	it('falls back to the programme when nothing was set', () => {
		const t = resolveTime('zmittag', { start: '11:00', end: '11:45' }, { from: null, to: null });
		expect(t.from).toBe(11 * 60);
		expect(t.to).toBe(11 * 60 + 45);
	});
});

describe('placeDay — overlapping meals', () => {
	const axis = axisFor([]);

	it('gives a day without overlaps one full-width lane each', () => {
		const placed = placeDay(
			[
				{ slot: 'zmorge', time: null },
				{ slot: 'znacht', time: null }
			],
			axis
		);
		expect(placed.map((p) => [p.lane, p.lanes])).toEqual([
			[0, 1],
			[0, 1]
		]);
	});

	it('splits two meals that share an hour', () => {
		const placed = placeDay(
			[
				{ slot: 'zmittag', time: null, served: { from: '12:00', to: '13:30' } },
				{ slot: 'zvieri', time: null, served: { from: '13:00', to: '14:00' } }
			],
			axis
		);
		expect(placed.map((p) => [p.lane, p.lanes])).toEqual([
			[0, 2],
			[1, 2]
		]);
	});

	it('keeps one overlap from narrowing the rest of the day', () => {
		const placed = placeDay(
			[
				{ slot: 'zmorge', time: null, served: { from: '07:00', to: '08:00' } },
				{ slot: 'zmittag', time: null, served: { from: '12:00', to: '13:00' } },
				{ slot: 'zvieri', time: null, served: { from: '12:30', to: '13:30' } }
			],
			axis
		);
		expect(placed[0].lanes).toBe(1);
		expect(placed[1].lanes).toBe(2);
		expect(placed[2].lanes).toBe(2);
	});

	it('reuses a lane once the meal holding it has ended', () => {
		const placed = placeDay(
			[
				{ slot: 'zmorge', time: null, served: { from: '08:00', to: '11:00' } },
				{ slot: 'zmittag', time: null, served: { from: '08:30', to: '09:30' } },
				{ slot: 'zvieri', time: null, served: { from: '09:45', to: '10:45' } }
			],
			axis
		);
		expect(placed.map((p) => p.lane)).toEqual([0, 1, 1]);
		expect(placed.every((p) => p.lanes === 2)).toBe(true);
	});
});
