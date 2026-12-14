/**
 * Reading a subscription state out of a Stripe webhook event, and storing it.
 *
 * The reading half is pure, so the mapping from Stripe's many event shapes to
 * the four states this app knows is testable without Stripe, a database or a
 * network. The storing half is one statement.
 *
 * No card detail is ever read or kept — only the customer id Stripe assigns,
 * which is what lets a later event find the same account.
 */

import { db } from './db';
import { normalizeEmail } from './accounts';

/** The states `accounts.subscription` may hold. */
export type SubscriptionState = 'none' | 'active' | 'past_due' | 'canceled';

const KNOWN_STATES: readonly SubscriptionState[] = ['none', 'active', 'past_due', 'canceled'];

/** What an event says about one account. */
export interface SubscriptionChange {
	/** Stripe's customer id, the stable handle across events. */
	customerId: string | null;
	/** The address Stripe has, used when no customer id is on file yet. */
	email: string | null;
	state: SubscriptionState;
}

function asString(value: unknown): string | null {
	return typeof value === 'string' && value.length > 0 ? value : null;
}

function asRecord(value: unknown): Record<string, unknown> {
	return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

/**
 * Maps Stripe's subscription status onto ours.
 *
 * Stripe has more statuses than this app has meanings. `trialing` counts as
 * active because the user should have access; `incomplete` and `unpaid` count
 * as past due because something needs their attention but nothing is revoked
 * yet. Anything unrecognised becomes `none` rather than silently granting
 * access — a status this code has never heard of is not a reason to assume
 * someone paid.
 */
export function mapStripeStatus(status: unknown): SubscriptionState {
	switch (status) {
		case 'active':
		case 'trialing':
			return 'active';
		case 'past_due':
		case 'incomplete':
		case 'unpaid':
			return 'past_due';
		case 'canceled':
		case 'incomplete_expired':
			return 'canceled';
		default:
			return 'none';
	}
}

/**
 * What an event means, or `null` when it means nothing for an account.
 *
 * @param event the parsed webhook body
 */
export function readSubscriptionChange(event: unknown): SubscriptionChange | null {
	const top = asRecord(event);
	const type = asString(top.type);
	if (!type) return null;

	const object = asRecord(asRecord(top.data).object);
	const customerId = asString(object.customer);

	if (type === 'checkout.session.completed') {
		// A completed checkout has no subscription status of its own; the
		// payment went through, which is what "active" means here.
		const details = asRecord(object.customer_details);
		return {
			customerId,
			email: asString(object.customer_email) ?? asString(details.email),
			state: 'active'
		};
	}

	if (type === 'customer.subscription.deleted') {
		return { customerId, email: null, state: 'canceled' };
	}

	if (type === 'customer.subscription.updated' || type === 'customer.subscription.created') {
		return { customerId, email: null, state: mapStripeStatus(object.status) };
	}

	return null;
}

/** Why a change could not be stored. */
export type StoreOutcome = 'stored' | 'no-database' | 'no-account' | 'nothing-to-identify';

/**
 * Writes the new state onto the account.
 *
 * Matched by Stripe customer id first, and by e-mail only when no account
 * carries that id yet — which is the case for the very first checkout. The
 * id is written at the same time, so every later event matches on it.
 */
export async function storeSubscriptionChange(change: SubscriptionChange): Promise<StoreOutcome> {
	const sql = db();
	if (!sql) return 'no-database';

	if (change.customerId) {
		const byId = await sql`
			UPDATE accounts SET subscription = ${change.state}
			WHERE stripe_customer = ${change.customerId}
			RETURNING id
		`;
		if (byId.count > 0) return 'stored';
	}

	if (!change.email) return 'nothing-to-identify';

	const byEmail = await sql`
		UPDATE accounts
		SET subscription = ${change.state},
		    stripe_customer = COALESCE(${change.customerId}, stripe_customer)
		WHERE email = ${normalizeEmail(change.email)}
		RETURNING id
	`;
	return byEmail.count > 0 ? 'stored' : 'no-account';
}

/** Guards a value read back from the database. */
export function isSubscriptionState(value: unknown): value is SubscriptionState {
	return KNOWN_STATES.includes(value as SubscriptionState);
}
