import { json, text } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { config, isConfigured } from '$lib/server/env';
import { verifyStripeSignature } from '$lib/server/stripe-signature';
import { readSubscriptionChange, storeSubscriptionChange } from '$lib/server/subscriptions';

/**
 * Stripe webhook receiver (Phase 5).
 *
 * Verifies the signature over the raw body, then records what the event says
 * about the account's subscription. No card detail is read or stored — only
 * the customer id Stripe assigns.
 *
 * The response is 200 for anything that was understood, including events
 * this app has no use for. Stripe retries a non-2xx for days, so answering
 * with an error because an account is not found here would mean the same
 * event arriving again every few hours forever.
 */
export const POST: RequestHandler = async ({ request }) => {
	if (!isConfigured.webhooks) return text('webhooks not configured', { status: 503 });

	const payload = await request.text();
	const signature = request.headers.get('stripe-signature') ?? '';
	if (!verifyStripeSignature(payload, signature, config.stripeWebhookSecret)) {
		return text('invalid signature', { status: 400 });
	}

	// The signature already proves the body came from Stripe, but a truncated
	// or unexpected payload must still not take the endpoint down.
	let event: unknown;
	try {
		event = JSON.parse(payload);
	} catch {
		return text('invalid payload', { status: 400 });
	}

	const change = readSubscriptionChange(event);
	if (!change) return json({ received: true, handled: false });

	try {
		const outcome = await storeSubscriptionChange(change);
		// Logged without the address: the operator needs to know a write was
		// skipped, not who it was about.
		if (outcome !== 'stored') console.info(`[stripe] ${outcome}`);
		return json({ received: true, handled: outcome === 'stored' });
	} catch (error) {
		// A database that is down is the one case worth a retry, so this is
		// the one case that answers with an error.
		console.error('[stripe] subscription write failed', error);
		return text('storage unavailable', { status: 503 });
	}
};
