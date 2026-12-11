/**
 * Turns an {@link EcampErrorCode} into a sentence a user can act on.
 *
 * This lives in the application, not in `lib/ecamp`: the client modules are
 * written so they could be published as a reference integration, and a library
 * that hard-codes German sentences is useless to the French and Italian tools
 * in the same ecosystem — and to this app, which already speaks all three.
 *
 * Each message says what happened *and* what the user can do about it. "Error
 * 502" tells somebody standing in a camp kitchen nothing.
 */

import type { EcampErrorCode } from '$lib/ecamp/errors';

type Catalogue = Record<EcampErrorCode, string>;

const DE: Catalogue = {
	unreachable:
		'eCamp ist gerade nicht erreichbar. Bitte später erneut versuchen – der PDF-Import funktioniert unabhängig davon.',
	bot_protected:
		'eCamp lässt diesen Zugriff noch nicht zu. Der Direktimport braucht eine Freigabe durch das eCamp-Team – bitte vorerst den PDF-Import nutzen.',
	unauthenticated: 'Die Verbindung zu eCamp ist abgelaufen. Bitte neu anmelden.',
	forbidden: 'Dieses Lager ist für dein eCamp-Konto nicht freigegeben.',
	not_found: 'Dieses Lager oder diese Periode gibt es in eCamp nicht mehr.',
	unexpected_response:
		'eCamp hat unerwartet geantwortet – vermutlich hat sich die Schnittstelle geändert. Bitte den PDF-Import nutzen und uns Bescheid geben.',
	oauth_failed: 'Die Anmeldung bei eCamp wurde abgebrochen oder abgelehnt.',
	oauth_state_mismatch:
		'Die Anmeldung konnte nicht zugeordnet werden – vermutlich war der Tab zu lange offen. Bitte noch einmal starten.',
	server_error: 'Bei eCamp ist ein Fehler aufgetreten. Bitte später erneut versuchen.'
};

const FR: Catalogue = {
	unreachable:
		"eCamp n'est pas joignable actuellement. Réessaie plus tard – l'import PDF fonctionne indépendamment.",
	bot_protected:
		"eCamp n'autorise pas encore cet accès. L'import direct nécessite une validation de l'équipe eCamp – utilise l'import PDF pour l'instant.",
	unauthenticated: 'La connexion à eCamp a expiré. Merci de te reconnecter.',
	forbidden: "Ce camp n'est pas accessible avec ton compte eCamp.",
	not_found: "Ce camp ou cette période n'existe plus dans eCamp.",
	unexpected_response:
		"eCamp a répondu de façon inattendue – l'interface a probablement changé. Utilise l'import PDF et préviens-nous.",
	oauth_failed: 'La connexion à eCamp a été annulée ou refusée.',
	oauth_state_mismatch:
		"La connexion n'a pas pu être associée – l'onglet est sans doute resté ouvert trop longtemps. Merci de recommencer.",
	server_error: "Une erreur s'est produite chez eCamp. Réessaie plus tard."
};

const IT: Catalogue = {
	unreachable:
		"eCamp non è raggiungibile al momento. Riprova più tardi – l'importazione PDF funziona comunque.",
	bot_protected:
		"eCamp non consente ancora questo accesso. L'importazione diretta richiede l'autorizzazione del team eCamp – per ora usa l'importazione PDF.",
	unauthenticated: 'La connessione a eCamp è scaduta. Effettua di nuovo l’accesso.',
	forbidden: 'Questo campo non è accessibile con il tuo account eCamp.',
	not_found: 'Questo campo o questo periodo non esiste più in eCamp.',
	unexpected_response:
		"eCamp ha risposto in modo inatteso – probabilmente l'interfaccia è cambiata. Usa l'importazione PDF e avvisaci.",
	oauth_failed: "L'accesso a eCamp è stato annullato o rifiutato.",
	oauth_state_mismatch:
		'Non è stato possibile associare l’accesso – probabilmente la scheda è rimasta aperta troppo a lungo. Riprova.',
	server_error: 'Si è verificato un errore in eCamp. Riprova più tardi.'
};

const CATALOGUES: Record<string, Catalogue> = { de: DE, fr: FR, it: IT };

/** The message for a code, falling back to German for an unknown locale. */
export function messageFor(code: EcampErrorCode, locale = 'de'): string {
	return (CATALOGUES[locale] ?? DE)[code] ?? DE.server_error;
}
