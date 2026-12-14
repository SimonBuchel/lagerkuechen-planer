/**
 * Server-side configuration (Phase 5). Reads secrets from the environment at
 * runtime — nothing is hardcoded. Each integration exposes an `isConfigured`
 * flag so features degrade gracefully (and the app runs) when keys are absent.
 *
 * Required env vars (set them in the hosting platform, EU/CH region):
 *   AUTH_SECRET            - HMAC secret for magic-link tokens
 *   RESEND_API_KEY         - Resend mail API key
 *   MAIL_FROM              - verified sender address
 *   STRIPE_SECRET_KEY      - Stripe secret key (test or live)
 *   STRIPE_WEBHOOK_SECRET  - Stripe webhook signing secret
 *   STRIPE_PRICE_ID        - the subscription/one-off price id
 *   DATABASE_URL           - Postgres connection string (EU region)
 *   CRON_SECRET            - bearer token for the retention cron (defaults to AUTH_SECRET)
 *   PUBLIC_BASE_URL        - external base URL for links
 *
 * Optional, for the eCamp direct import:
 *   ECAMP_DIRECT_IMPORT    - "1" to enable the eCamp routes at all
 *   ECAMP_OAUTH_CLIENT_ID  - the client id eCamp registered for this app
 *   ECAMP_OAUTH_ISSUER     - override for a self-hosted eCamp/Keycloak
 *   ECAMP_API_BASE         - override for a self-hosted eCamp API
 */

import { env } from '$env/dynamic/private';
// A PUBLIC_-prefixed variable is deliberately absent from $env/dynamic/private.
// Reading PUBLIC_BASE_URL from there silently yielded undefined, so every
// magic link in production pointed at http://localhost:5173.
import { env as publicEnv } from '$env/dynamic/public';

export const config = {
	authSecret: env.AUTH_SECRET ?? '',
	resendApiKey: env.RESEND_API_KEY ?? '',
	mailFrom: env.MAIL_FROM ?? '',
	stripeSecretKey: env.STRIPE_SECRET_KEY ?? '',
	stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET ?? '',
	stripePriceId: env.STRIPE_PRICE_ID ?? '',
	databaseUrl: env.DATABASE_URL ?? '',
	/**
	 * Token the retention cron must present.
	 *
	 * Vercel sends `Authorization: Bearer $CRON_SECRET` on a scheduled call,
	 * so the name is theirs. Falls back to AUTH_SECRET, which keeps a
	 * deployment that only sets one secret working.
	 */
	cronSecret: env.CRON_SECRET || env.AUTH_SECRET || '',
	/**
	 * The externally reachable origin, used for magic links and the OAuth
	 * redirect URI. Public by nature — it is in every link already.
	 */
	baseUrl: publicEnv.PUBLIC_BASE_URL || 'http://localhost:5173',
	anthropicApiKey: env.ANTHROPIC_API_KEY ?? '',
	/** eCamp v3 API base (direct import). Override only for a self-hosted eCamp. */
	ecampApiBase: env.ECAMP_API_BASE ?? 'https://app.ecamp3.ch/api',
	/** Set to "1" once eCamp has cleared server-side access (bot protection). */
	ecampDirectImport: env.ECAMP_DIRECT_IMPORT ?? '',
	/** OIDC issuer of the eCamp Keycloak realm. */
	ecampIssuer: env.ECAMP_OAUTH_ISSUER ?? 'https://app.ecamp3.ch/keycloak/realms/ecamp',
	/** The client id eCamp registered for this app. Empty until they issue one. */
	ecampClientId: env.ECAMP_OAUTH_CLIENT_ID ?? '',
	/** Google OAuth client, from the Google Cloud console. */
	googleClientId: env.GOOGLE_CLIENT_ID ?? '',
	googleClientSecret: env.GOOGLE_CLIENT_SECRET ?? ''
};

/**
 * The OAuth client configuration.
 *
 * The redirect URI is derived from `PUBLIC_BASE_URL` rather than configured
 * separately: it has to match what is registered with eCamp **exactly**, and
 * two settings that must agree are two settings that will eventually disagree.
 */
export function oauthConfig() {
	return {
		issuer: config.ecampIssuer,
		clientId: config.ecampClientId,
		redirectUri: `${config.baseUrl.replace(/\/+$/, '')}/api/ecamp/oauth/callback`
	};
}

export const isConfigured = {
	auth: config.authSecret.length >= 16,
	mail: config.resendApiKey.length > 0 && config.mailFrom.length > 0,
	payments: config.stripeSecretKey.length > 0 && config.stripePriceId.length > 0,
	webhooks: config.stripeWebhookSecret.length > 0,
	database: config.databaseUrl.length > 0,
	cron: config.cronSecret.length >= 16,
	ai: config.anthropicApiKey.length > 0,
	ecamp: config.ecampDirectImport === '1',
	/** OAuth needs both the feature flag and a client id from eCamp. */
	ecampOauth: config.ecampDirectImport === '1' && config.ecampClientId.length > 0,
	/**
	 * "Sign in with Google" needs both halves of the client. Without them the
	 * button is not rendered at all, rather than rendered and broken.
	 */
	google: config.googleClientId.length > 0 && config.googleClientSecret.length > 0
};
