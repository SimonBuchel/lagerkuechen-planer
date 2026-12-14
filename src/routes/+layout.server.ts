import type { LayoutServerLoad } from './$types';
import { isConfigured } from '$lib/server/env';
import { sessionEmail } from '$lib/server/session';

/**
 * Exposes which optional integrations are configured, so the UI can hide the
 * account/login entry point on a free deployment where auth isn't set up.
 */
export const load: LayoutServerLoad = ({ cookies }) => ({
	authConfigured: isConfigured.auth,
	/** The signed-in address, so the navbar can show the camp list and real initials. */
	email: sessionEmail(cookies),
	/** Whether camps can be stored at all — the autosave stays off without it. */
	databaseConfigured: isConfigured.database,
	aiConfigured: isConfigured.ai,
	ecampImport: isConfigured.ecamp,
	/** True once eCamp has issued a client id, so the OAuth button can appear. */
	ecampOauth: isConfigured.ecampOauth
});
