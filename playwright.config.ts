import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests (Kapitel 9).
 *
 * These cover what the unit tests structurally cannot: a flow that crosses
 * the client/server boundary. Signing in, saving a camp and getting it back
 * after a reload is three modules, two processes and a cookie — each part is
 * tested on its own, and the seam between them is where the work gets lost.
 *
 * The suite runs against a production build rather than the dev server, so
 * it exercises the same bundle, the same adapter output and the same
 * security headers that a visitor gets.
 */
export default defineConfig({
	testDir: 'e2e',
	// A camp import parses a PDF; that is slower than a click.
	timeout: 30_000,
	expect: { timeout: 7_000 },
	// Serial locally so a failure is readable; CI gets the parallelism.
	fullyParallel: !!process.env.CI,
	// A test that only passes on a retry is a flaky test, and should say so.
	retries: process.env.CI ? 1 : 0,
	forbidOnly: !!process.env.CI,
	reporter: process.env.CI ? 'github' : [['list']],
	use: {
		baseURL: 'http://localhost:4173',
		trace: 'retain-on-failure',
		screenshot: 'only-on-failure'
	},
	webServer: {
		command: 'npm run build:e2e && npm run preview -- --port 4173',
		port: 4173,
		reuseExistingServer: !process.env.CI,
		timeout: 120_000,
		// The suite needs auth switched on; the secret is a test value and
		// exists only for the lifetime of this server.
		env: {
			// Builds without the Vercel adapter; see the note in vite.config.ts.
			E2E: '1',
			AUTH_SECRET: 'e2e-secret-value-not-used-anywhere-else',
			PUBLIC_BASE_URL: 'http://localhost:4173'
		}
	},
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }]
});
