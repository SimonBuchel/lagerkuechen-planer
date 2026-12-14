import { describe, expect, it } from 'vitest';
import { isSubscriptionState, mapStripeStatus, readSubscriptionChange } from './subscriptions';

describe('mapStripeStatus', () => {
	it('treats a trial as active, because access should work', () => {
		expect(mapStripeStatus('active')).toBe('active');
		expect(mapStripeStatus('trialing')).toBe('active');
	});

	it('treats payment trouble as past due, not as cancelled', () => {
		for (const status of ['past_due', 'incomplete', 'unpaid']) {
			expect(mapStripeStatus(status)).toBe('past_due');
		}
	});

	it('treats an ended subscription as cancelled', () => {
		expect(mapStripeStatus('canceled')).toBe('canceled');
		expect(mapStripeStatus('incomplete_expired')).toBe('canceled');
	});

	it('never grants access for a status it does not know', () => {
		// A new Stripe status must not accidentally mean "paid".
		for (const status of ['paused', 'something_new', '', null, undefined, 42, {}]) {
			expect(mapStripeStatus(status)).toBe('none');
		}
	});
});

describe('readSubscriptionChange', () => {
	it('reads a completed checkout as active, with the address', () => {
		expect(
			readSubscriptionChange({
				type: 'checkout.session.completed',
				data: { object: { customer: 'cus_1', customer_email: 'a@b.ch' } }
			})
		).toEqual({ customerId: 'cus_1', email: 'a@b.ch', state: 'active' });
	});

	it('falls back to customer_details for the address', () => {
		const change = readSubscriptionChange({
			type: 'checkout.session.completed',
			data: { object: { customer: 'cus_1', customer_details: { email: 'c@d.ch' } } }
		});
		expect(change?.email).toBe('c@d.ch');
	});

	it('reads a deletion as cancelled', () => {
		expect(
			readSubscriptionChange({
				type: 'customer.subscription.deleted',
				data: { object: { customer: 'cus_9', status: 'canceled' } }
			})
		).toEqual({ customerId: 'cus_9', email: null, state: 'canceled' });
	});

	it('reads an update through the status map', () => {
		const change = readSubscriptionChange({
			type: 'customer.subscription.updated',
			data: { object: { customer: 'cus_2', status: 'past_due' } }
		});
		expect(change).toEqual({ customerId: 'cus_2', email: null, state: 'past_due' });
	});

	it('ignores events that say nothing about an account', () => {
		for (const type of ['invoice.created', 'ping', 'charge.refunded']) {
			expect(readSubscriptionChange({ type, data: { object: {} } })).toBeNull();
		}
	});

	it('survives a payload with nothing in it', () => {
		for (const nonsense of [null, undefined, {}, [], 'x', 42, { type: 42 }]) {
			expect(readSubscriptionChange(nonsense)).toBeNull();
		}
	});

	it('copes with an event whose data is missing entirely', () => {
		const change = readSubscriptionChange({ type: 'customer.subscription.updated' });
		// Nothing to identify and no status: the safe reading is "none".
		expect(change).toEqual({ customerId: null, email: null, state: 'none' });
	});

	it('does not accept an empty string as a customer id', () => {
		const change = readSubscriptionChange({
			type: 'customer.subscription.deleted',
			data: { object: { customer: '' } }
		});
		expect(change?.customerId).toBeNull();
	});
});

describe('isSubscriptionState', () => {
	it('accepts the four states and nothing else', () => {
		for (const state of ['none', 'active', 'past_due', 'canceled']) {
			expect(isSubscriptionState(state)).toBe(true);
		}
		for (const bad of ['paid', '', null, 1, {}]) {
			expect(isSubscriptionState(bad)).toBe(false);
		}
	});
});
