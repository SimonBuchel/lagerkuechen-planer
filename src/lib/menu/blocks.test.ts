import { describe, expect, it } from 'vitest';
import {
	DEFAULT_BLOCKS,
	addBlock,
	blocksOf,
	isDefault,
	missingBlocks,
	moveBlock,
	removeBlock,
	reorderBlock,
	sanitizeBlocks,
	type BlockId
} from './blocks';

describe('blocksOf', () => {
	it('gives the default arrangement when nobody rearranged it', () => {
		expect(blocksOf(null)).toEqual([...DEFAULT_BLOCKS]);
		expect(blocksOf(undefined)).toEqual([...DEFAULT_BLOCKS]);
	});

	it('copies rather than hands out the stored array', () => {
		const stored: BlockId[] = ['notizen'];
		const out = blocksOf(stored);
		out.push('zutaten');
		expect(stored).toEqual(['notizen']);
	});
});

describe('moveBlock', () => {
	it('swaps a block with its neighbour', () => {
		expect(moveBlock(['personen', 'zutaten', 'notizen'], 'zutaten', -1)).toEqual([
			'zutaten',
			'personen',
			'notizen'
		]);
		expect(moveBlock(['personen', 'zutaten', 'notizen'], 'zutaten', 1)).toEqual([
			'personen',
			'notizen',
			'zutaten'
		]);
	});

	it('does nothing at the ends, and nothing for a block that is not there', () => {
		expect(moveBlock(['personen', 'zutaten'], 'personen', -1)).toEqual(['personen', 'zutaten']);
		expect(moveBlock(['personen', 'zutaten'], 'zutaten', 1)).toEqual(['personen', 'zutaten']);
		expect(moveBlock(['personen'], 'notizen', 1)).toEqual(['personen']);
	});
});

describe('removeBlock and addBlock', () => {
	it('takes a block off the page and offers it back', () => {
		const without = removeBlock([...DEFAULT_BLOCKS], 'zutaten');
		expect(without).not.toContain('zutaten');
		expect(missingBlocks(without)).toEqual(['zutaten']);
	});

	it('adds at the end, and adding twice changes nothing', () => {
		expect(addBlock(['personen'], 'notizen')).toEqual(['personen', 'notizen']);
		expect(addBlock(['personen', 'notizen'], 'notizen')).toEqual(['personen', 'notizen']);
	});
});

describe('sanitizeBlocks', () => {
	it('keeps an arrangement that differs from the default', () => {
		expect(sanitizeBlocks(['notizen', 'zutaten'])).toEqual(['notizen', 'zutaten']);
	});

	it('collapses the default arrangement to null, so nothing is stored for nothing', () => {
		expect(sanitizeBlocks([...DEFAULT_BLOCKS])).toBeNull();
	});

	it('drops unknown ids and duplicates', () => {
		expect(sanitizeBlocks(['notizen', 'erfunden', 'notizen', 7])).toEqual(['notizen']);
	});

	it('treats nonsense and an empty list as "never rearranged"', () => {
		expect(sanitizeBlocks(null)).toBeNull();
		expect(sanitizeBlocks('notizen')).toBeNull();
		expect(sanitizeBlocks([])).toBeNull();
		expect(sanitizeBlocks(['erfunden'])).toBeNull();
	});
});

describe('isDefault', () => {
	it('is true only for the exact default order', () => {
		expect(isDefault([...DEFAULT_BLOCKS])).toBe(true);
		expect(isDefault([...DEFAULT_BLOCKS].reverse())).toBe(false);
		expect(isDefault(['personen'])).toBe(false);
	});
});

describe('reorderBlock', () => {
	const four: BlockId[] = ['personen', 'zutaten', 'zubereitung', 'notizen'];

	it('drops a block after the one it was dragged down onto', () => {
		expect(reorderBlock(four, 'personen', 'zubereitung')).toEqual([
			'zutaten',
			'zubereitung',
			'personen',
			'notizen'
		]);
	});

	it('drops a block before the one it was dragged up onto', () => {
		expect(reorderBlock(four, 'notizen', 'zutaten')).toEqual([
			'personen',
			'notizen',
			'zutaten',
			'zubereitung'
		]);
	});

	it('leaves the order alone when there is nowhere to go', () => {
		expect(reorderBlock(four, 'zutaten', 'zutaten')).toEqual(four);
		expect(reorderBlock(four, 'zutaten', 'erfunden' as BlockId)).toEqual(four);
	});

	it('swaps neighbours, the same as the arrow buttons do', () => {
		expect(reorderBlock(four, 'zutaten', 'zubereitung')).toEqual(moveBlock(four, 'zutaten', 1));
	});
});
