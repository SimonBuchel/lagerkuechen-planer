/**
 * Formatting shared by every view that shows an amount.
 *
 * Kept in one place because the kitchen reads these numbers off a phone in a
 * tent: "1.25 kg" and "1250 g" are the same amount, but a list that switches
 * between them mid-column is a list that gets misread.
 */

/** An amount with its unit, switched to kg/l once it passes a thousand. */
export function formatAmount(amount: number, unit: 'g' | 'ml' | 'stk'): string {
	if (unit === 'stk') return `${Math.round(amount)} Stk`;
	if (unit === 'g') {
		return amount >= 1000 ? `${(amount / 1000).toFixed(2)} kg` : `${Math.round(amount)} g`;
	}
	return amount >= 1000 ? `${(amount / 1000).toFixed(2)} l` : `${Math.round(amount)} ml`;
}
