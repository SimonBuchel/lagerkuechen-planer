/**
 * What an ingredient is actually sold in (Kapitel 7.3).
 *
 * A shopping list that says "1.4 kg Bouillon" is useless at the counter: the
 * shop sells tins, sacks and Mödeli. So every amount is rounded up to whole
 * packages, and the rounding is shown rather than hidden.
 *
 * Each ingredient has a *ladder* of sizes, not one size. Bouillon comes in a
 * 250 g tin and in a 1 kg catering tin, potatoes in a 2.5 kg and a 12.5 kg
 * sack. Which one a camp buys is not a mode it should have to switch — it
 * follows from how much it needs, and {@link choosePack} works it out: the
 * largest pack that does not overshoot by much, and the smallest pack on the
 * ladder when none of them fit.
 *
 * That is also why the old Grossverbraucher switch is gone. A camp of 30
 * buying 14 kg of pasta wants the 5 kg sacks whether or not anybody ticked a
 * box, and the same camp needing 140 g of bouillon does not want a kilo of
 * it because the box is ticked.
 */

import type { PackageSize } from './types';

function norm(text: string): string {
	return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

interface PackRule {
	keywords: string[];
	/** Smallest first. Every size must be in the same unit. */
	sizes: PackageSize[];
}

const RULES: PackRule[] = [
	{
		keywords: ['spaghetti', 'teigwaren', 'hornli', 'pasta', 'lasagne', 'spatzli', 'gnocchi'],
		sizes: [
			{ label: '500 g Päckli', amount: 500, unit: 'g' },
			{ label: '5 kg Sack', amount: 5000, unit: 'g' }
		]
	},
	{
		keywords: ['reis', 'couscous', 'polenta', 'linsen'],
		sizes: [
			{ label: '1 kg Pack', amount: 1000, unit: 'g' },
			{ label: '5 kg Sack', amount: 5000, unit: 'g' }
		]
	},
	{
		keywords: ['mehl', 'griess', 'zucker', 'paniermehl'],
		sizes: [
			{ label: '1 kg Pack', amount: 1000, unit: 'g' },
			{ label: '5 kg Sack', amount: 5000, unit: 'g' }
		]
	},
	{
		keywords: ['kartoffel'],
		sizes: [
			{ label: '2.5 kg Sack', amount: 2500, unit: 'g' },
			{ label: '12.5 kg Sack', amount: 12500, unit: 'g' }
		]
	},
	{
		keywords: [
			'hack',
			'fleisch',
			'poulet',
			'wurst',
			'speck',
			'wienerli',
			'aufschnitt',
			'schinken',
			'fisch'
		],
		sizes: [
			{ label: '500 g Pack', amount: 500, unit: 'g' },
			{ label: '1 kg Pack', amount: 1000, unit: 'g' },
			{ label: '5 kg Gebinde', amount: 5000, unit: 'g' }
		]
	},
	{
		keywords: ['kase', 'mozzarella', 'raclette', 'quark'],
		sizes: [
			{ label: '250 g Stück', amount: 250, unit: 'g' },
			{ label: '1 kg Stück', amount: 1000, unit: 'g' },
			{ label: '3 kg Block', amount: 3000, unit: 'g' }
		]
	},
	{
		keywords: ['milch', 'oel', 'ol ', 'bratol'],
		sizes: [
			{ label: '1 l', amount: 1000, unit: 'ml' },
			{ label: '10 l Kanister', amount: 10000, unit: 'ml' }
		]
	},
	{
		keywords: ['rahm', 'sauerrahm', 'joghurt', 'guss'],
		sizes: [
			{ label: '2 dl', amount: 200, unit: 'ml' },
			{ label: '5 dl', amount: 500, unit: 'ml' },
			{ label: '2 l', amount: 2000, unit: 'ml' }
		]
	},
	{
		keywords: ['butter'],
		sizes: [
			{ label: '250 g Mödeli', amount: 250, unit: 'g' },
			{ label: '1 kg Block', amount: 1000, unit: 'g' }
		]
	},
	{
		keywords: ['konfi', 'schoko', 'schokolade'],
		sizes: [
			{ label: '200 g Tafel', amount: 200, unit: 'g' },
			{ label: '500 g', amount: 500, unit: 'g' },
			{ label: '2 kg', amount: 2000, unit: 'g' }
		]
	},
	{
		// Seasoning is bought by the spoonful and sold by the tin: without a
		// small rung a camp needing 70 g of bouillon buys a kilo of it.
		keywords: ['bouillon', 'currypaste', 'kakao', 'senf', 'ketchup', 'salsa'],
		sizes: [
			{ label: '250 g Dose', amount: 250, unit: 'g' },
			{ label: '1 kg Dose', amount: 1000, unit: 'g' },
			{ label: '5 kg Dose', amount: 5000, unit: 'g' }
		]
	},
	{
		keywords: ['salz', 'krauter', 'gewurz', 'pfeffer', 'paprika'],
		sizes: [
			{ label: '50 g Streuer', amount: 50, unit: 'g' },
			{ label: '250 g Dose', amount: 250, unit: 'g' },
			{ label: '1 kg Pack', amount: 1000, unit: 'g' }
		]
	},
	{
		keywords: ['ei', 'eier'],
		sizes: [
			{ label: '10er Karton', amount: 10, unit: 'stk' },
			{ label: '30er Karton', amount: 30, unit: 'stk' }
		]
	},
	{
		keywords: [
			'gemuse',
			'salat',
			'frucht',
			'apfel',
			'banane',
			'zwiebel',
			'peperoni',
			'champignon',
			'ruebli',
			'kurbis',
			'rohkost',
			'saison'
		],
		sizes: [
			{ label: '500 g', amount: 500, unit: 'g' },
			{ label: '1 kg', amount: 1000, unit: 'g' },
			{ label: '5 kg Harass', amount: 5000, unit: 'g' }
		]
	}
];

/** What is sold loose, when the name says nothing. */
const FALLBACK: Record<'g' | 'ml' | 'stk', PackageSize[]> = {
	g: [
		{ label: '500 g', amount: 500, unit: 'g' },
		{ label: '1 kg', amount: 1000, unit: 'g' },
		{ label: '5 kg', amount: 5000, unit: 'g' }
	],
	ml: [
		{ label: '5 dl', amount: 500, unit: 'ml' },
		{ label: '1 l', amount: 1000, unit: 'ml' },
		{ label: '10 l', amount: 10000, unit: 'ml' }
	],
	stk: [{ label: 'Stück', amount: 1, unit: 'stk' }]
};

/** The ladder of sizes an ingredient is sold in, smallest first. */
export function packOptions(name: string, unit: 'g' | 'ml' | 'stk'): PackageSize[] {
	const n = norm(name);
	for (const rule of RULES) {
		const sizes = rule.sizes.filter((s) => s.unit === unit);
		if (sizes.length > 0 && rule.keywords.some((k) => n.includes(k.trim()))) return sizes;
	}
	return FALLBACK[unit];
}

/**
 * How much slack a bigger pack may carry before a smaller one is better.
 *
 * Thirty per cent: a camp happily takes a 5 kg sack for 4 kg of pasta, and
 * does not take a kilo tin for 140 g of bouillon.
 */
const SLACK = 1.3;

/**
 * The pack to buy, and how many of them.
 *
 * Walks the ladder from the largest down and takes the first size whose whole
 * packs stay within {@link SLACK} of what is needed. If every size overshoots
 * — which is what happens when the need is smaller than the smallest pack —
 * it takes the smallest one, because that is the least the shop will sell.
 */
export function choosePack(
	need: number,
	sizes: readonly PackageSize[]
): { size: PackageSize; packs: number } {
	const ladder = [...sizes].sort((a, b) => a.amount - b.amount);
	const smallest = ladder[0];
	for (let i = ladder.length - 1; i >= 0; i--) {
		const size = ladder[i];
		const packs = Math.max(1, Math.ceil(need / size.amount));
		if (packs * size.amount <= need * SLACK) return { size, packs };
	}
	return { size: smallest, packs: Math.max(1, Math.ceil(need / smallest.amount)) };
}

/** The pack an ingredient is bought in, for the amount this camp needs. */
export function packageFor(
	name: string,
	unit: 'g' | 'ml' | 'stk',
	need: number
): { size: PackageSize; packs: number } {
	return choosePack(need, packOptions(name, unit));
}
