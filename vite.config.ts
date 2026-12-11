import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-vercel';
import { sveltekit } from '@sveltejs/kit/vite';

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			// Hosting auf Vercel, Region Frankfurt (EU) – Kapitel 9: EU/CH erzwingen.
			adapter: adapter({ runtime: 'nodejs22.x', regions: ['fra1'] }),

			// Don't auto-register the service worker in dev (it caches modules and
			// causes stale HMR). We register it manually in production only.
			serviceWorker: { register: false },

			// Content-Security-Policy. SvelteKit adds the nonce to its own inline
			// hydration script, which is why this belongs here and not in a
			// hand-written header. Everything the app loads comes from its own
			// origin, so the policy can stay narrow.
			csp: {
				mode: 'auto',
				directives: {
					'default-src': ['self'],
					'script-src': ['self'],
					// Svelte writes inline style attributes for transitions and the
					// dossier's print colours; styles cannot execute script.
					'style-src': ['self', 'unsafe-inline'],
					'img-src': ['self', 'data:'],
					'font-src': ['self'],
					// The client only ever calls this app's own API routes.
					'connect-src': ['self'],
					'object-src': ['none'],
					'base-uri': ['self'],
					'form-action': ['self'],
					'frame-ancestors': ['none'],
					'upgrade-insecure-requests': true
				}
			}
		})
	],
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
