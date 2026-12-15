/**
 * Transactional e-mail via Resend's REST API (Phase 5). Env-guarded: when the
 * mail key is absent (e.g. local dev) it logs instead of sending, so nothing
 * breaks. No SDK dependency — a plain fetch keeps the surface small.
 */

import { config, isConfigured } from './env';

export interface MailResult {
	sent: boolean;
	/** Present when not sent (not configured, or an API error). */
	reason?: string;
}

/**
 * Sends a password-reset link, or logs it when mail is not configured.
 *
 * The link is escaped even though the app builds it: it carries a token that
 * ends up inside an HTML attribute, and "we built this string ourselves" is
 * exactly the assumption that stops being true later.
 */
export async function sendPasswordReset(to: string, link: string): Promise<MailResult> {
	const subject = 'Passwort zurücksetzen – Lagerküchen-Planer';
	const safe = escape(link);
	const html = `<p>Hallo</p><p>Mit diesem Link kannst du ein neues Passwort setzen (1 Stunde gültig):</p>
<p><a href="${safe}">Neues Passwort setzen</a></p>
<p>Wenn du das nicht angefordert hast, ignoriere diese Mail. Dein Passwort bleibt dann unverändert.</p>`;
	return send(to, subject, html, `Passwort-Reset für ${to}: ${link}`);
}

/**
 * Invites somebody to a camp who has no account here yet.
 *
 * The link carries the whole invitation, so the mail is short and the person
 * lands on a page that explains itself. Whether they sign in or sign up
 * first is their business — the link waits either way.
 */
export async function sendCampInvitation(
	to: string,
	campName: string,
	invitedBy: string | null,
	link: string
): Promise<MailResult> {
	const camp = escape(campName);
	const who = invitedBy ? `${escape(invitedBy)} hat dich` : 'Du wurdest';
	const subject = `Einladung ins Lager «${campName}» – Lagerküchen-Planer`;
	const html = `<p>Hallo</p>
<p>${who} eingeladen, im Lagerküchen-Planer am Lager <strong>${camp}</strong> mitzuplanen.</p>
<p><a href="${escape(link)}">Einladung öffnen</a></p>
<p>Du brauchst dafür ein Konto. Falls du noch keines hast, kannst du auf der Seite direkt eines erstellen.</p>
<p>Wenn du damit nichts zu tun hast, ignoriere diese Mail einfach.</p>`;
	return send(to, subject, html, `Einladung für ${to} ins Lager "${campName}": ${link}`);
}

function escape(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

async function send(
	to: string,
	subject: string,
	html: string,
	devNote: string
): Promise<MailResult> {
	if (!isConfigured.mail) {
		console.info(`[mail] (nicht konfiguriert) ${devNote}`);
		return { sent: false, reason: 'not-configured' };
	}

	try {
		const res = await fetch('https://api.resend.com/emails', {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${config.resendApiKey}`,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({ from: config.mailFrom, to, subject, html })
		});
		if (!res.ok) return { sent: false, reason: `resend ${res.status}` };
		return { sent: true };
	} catch (err) {
		return { sent: false, reason: String(err) };
	}
}
