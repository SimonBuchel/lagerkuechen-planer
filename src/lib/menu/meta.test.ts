import { describe, expect, it } from 'vitest';
import {
	defaultMeta,
	effectiveTag,
	mealKey,
	metaIsEmpty,
	readMeta,
	sanitizeMeta,
	sanitizeMetaMap,
	writeMeta,
	type MealMeta
} from './meta';
import type { MenuPlan } from './plan';

const TEAM = new Set(['a', 'b']);

function emptyPlan(): MenuPlan {
	return { days: [] };
}

describe('mealKey', () => {
	it('names a meal by its day and slot', () => {
		expect(mealKey(0, 'zmittag')).toBe('0:zmittag');
	});
});

describe('readMeta', () => {
	it('answers for a plan that has no metadata at all', () => {
		expect(readMeta(emptyPlan(), 3, 'znacht')).toEqual(defaultMeta());
	});

	it('answers for a null plan, so a page can render before one exists', () => {
		expect(readMeta(null, 0, 'zmorge').status).toBe('offen');
	});
});

describe('writeMeta', () => {
	it('stores a change and reads it back', () => {
		const plan = emptyPlan();
		writeMeta(plan, 1, 'zmittag', { status: 'eingekauft', notes: 'Teig vorbereiten' });
		expect(readMeta(plan, 1, 'zmittag').status).toBe('eingekauft');
		expect(readMeta(plan, 1, 'zmittag').notes).toBe('Teig vorbereiten');
	});

	it('keeps the days untouched: metadata lives beside the slots', () => {
		const plan: MenuPlan = { days: [{ date: '2027-07-11', slots: {} as never }] };
		writeMeta(plan, 0, 'zmorge', { tag: 'vegan' });
		expect(plan.days[0].date).toBe('2027-07-11');
	});

	it('drops an entry again once it says nothing, so nothing empty is saved', () => {
		const plan = emptyPlan();
		writeMeta(plan, 0, 'zmorge', { tag: 'vegi' });
		expect(Object.keys(plan.meta ?? {})).toEqual(['0:zmorge']);
		writeMeta(plan, 0, 'zmorge', { tag: null });
		expect(plan.meta).toEqual({});
	});

	it('merges rather than replaces, so one field does not erase another', () => {
		const plan = emptyPlan();
		writeMeta(plan, 2, 'znacht', { cooks: ['a'] });
		writeMeta(plan, 2, 'znacht', { persons: 12 });
		expect(readMeta(plan, 2, 'znacht')).toMatchObject({ cooks: ['a'], persons: 12 });
	});
});

describe('metaIsEmpty', () => {
	it('treats whitespace-only notes as nothing entered', () => {
		expect(metaIsEmpty({ ...defaultMeta(), notes: '   ' })).toBe(true);
	});
});

describe('sanitizeMeta', () => {
	it('falls back to the defaults for a value of the wrong shape', () => {
		expect(sanitizeMeta('nope', TEAM)).toEqual(defaultMeta());
	});

	it('drops cooks the team no longer has', () => {
		const meta = sanitizeMeta({ cooks: ['a', 'gone', 'b'] }, TEAM);
		expect(meta.cooks).toEqual(['a', 'b']);
	});

	it('refuses an unknown status and an unknown colour', () => {
		const meta = sanitizeMeta({ status: 'erledigt', tag: 'blau' }, TEAM);
		expect(meta.status).toBe('offen');
		expect(meta.tag).toBeNull();
	});

	it('keeps a clock time only when it is one', () => {
		expect(sanitizeMeta({ startsAt: '10:45' }, TEAM).startsAt).toBe('10:45');
		expect(sanitizeMeta({ startsAt: '25:00' }, TEAM).startsAt).toBeNull();
		expect(sanitizeMeta({ startsAt: 'bald' }, TEAM).startsAt).toBeNull();
	});

	it('clamps a head count and refuses a nonsensical one', () => {
		expect(sanitizeMeta({ persons: 12.6 }, TEAM).persons).toBe(13);
		expect(sanitizeMeta({ persons: -4 }, TEAM).persons).toBeNull();
		expect(sanitizeMeta({ persons: 10 ** 9 }, TEAM).persons).toBe(2000);
	});

	it('caps a pasted essay rather than storing it whole', () => {
		const meta = sanitizeMeta({ notes: 'x'.repeat(10_000) }, TEAM);
		expect(meta.notes).toHaveLength(4000);
	});
});

describe('sanitizeMetaMap', () => {
	it('keeps well-formed keys and discards the rest', () => {
		const map = sanitizeMetaMap(
			{ '0:zmittag': { status: 'eingekauft' }, kaputt: { status: 'offen' } },
			TEAM
		);
		expect(Object.keys(map)).toEqual(['0:zmittag']);
	});

	it('drops entries that carry nothing', () => {
		expect(sanitizeMetaMap({ '1:znacht': {} }, TEAM)).toEqual({});
	});

	it('survives a map that is not a map', () => {
		expect(sanitizeMetaMap([1, 2, 3], TEAM)).toEqual({});
		expect(sanitizeMetaMap(null, TEAM)).toEqual({});
	});
});

describe('round trip', () => {
	it('survives storage: written, serialized, sanitized, unchanged', () => {
		const plan = emptyPlan();
		const written: Partial<MealMeta> = {
			tag: 'vegi',
			status: 'eingekauft',
			cooks: ['b'],
			notes: 'Ofen vorheizen',
			persons: 18,
			startsAt: '16:30'
		};
		writeMeta(plan, 4, 'znacht', written);
		const reloaded = sanitizeMetaMap(JSON.parse(JSON.stringify(plan.meta)), TEAM);
		expect(reloaded['4:znacht']).toEqual({ ...defaultMeta(), ...written });
	});
});

describe('effectiveTag', () => {
	it('takes the kitchen’s own label when there is one', () => {
		expect(effectiveTag({ ...defaultMeta(), tag: 'vegan' }, null)).toBe('vegan');
		// Even against a recipe that says otherwise.
		expect(effectiveTag({ ...defaultMeta(), tag: 'normal' }, 'vegan')).toBe('normal');
	});

	it('falls back to what the recipe is', () => {
		expect(effectiveTag(defaultMeta(), 'vegan')).toBe('vegan');
		expect(effectiveTag(defaultMeta(), 'vegetarian')).toBe('vegi');
	});

	it('is grey when nobody said anything', () => {
		expect(effectiveTag(defaultMeta(), null)).toBe('normal');
		expect(effectiveTag(defaultMeta(), 'omnivore')).toBe('normal');
	});
});

describe('metaIsEmpty — a meal that only has a time', () => {
	it('is not empty, so a dragged meal keeps where it was dropped', () => {
		expect(metaIsEmpty({ ...defaultMeta(), servedFrom: '10:25', servedTo: '11:10' })).toBe(false);
	});

	it('is still empty when nothing at all was set', () => {
		expect(metaIsEmpty(defaultMeta())).toBe(true);
	});
});
