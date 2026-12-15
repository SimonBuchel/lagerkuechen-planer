-- Lagerküchen-Planer — Datenbankschema (Phase 5)
-- PostgreSQL. In einer EU/CH-Region betreiben, Verschlüsselung at rest aktivieren
-- (z. B. Supabase EU / Neon EU). Kapitel 8: keine Klarnamen, nur Pseudonyme.
--
-- Personendaten (persons, allergies, consents) werden 90 Tage nach Lagerende
-- automatisch gelöscht (siehe db/README.md und lib/privacy/retention.ts).
-- Rezepte/Vorlagen sind keine Personendaten und bleiben.

CREATE TABLE IF NOT EXISTS accounts (
	id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	email         text NOT NULL UNIQUE,
	-- Zahlungsstatus aus Stripe (kein Kartendetail wird je gespeichert).
	subscription  text NOT NULL DEFAULT 'none',   -- none | active | past_due | canceled
	stripe_customer text,
	created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS camps (
	id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	account_id    uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
	name          text NOT NULL,
	place         text,
	start_date    date NOT NULL,
	end_date      date NOT NULL,
	-- Löschtermin für Personendaten = end_date + 90 Tage (Kapitel 8).
	-- date + integer ergibt wieder date; date + interval waere timestamp und
	-- muesste in die date-Spalte zurueckgecastet werden.
	deletion_due  date GENERATED ALWAYS AS (end_date + 90) STORED,
	created_at    timestamptz NOT NULL DEFAULT now()
);

-- Pseudonymisierte Personen — NIEMALS Klarnamen (Kapitel 8).
CREATE TABLE IF NOT EXISTS persons (
	id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	camp_id       uuid NOT NULL REFERENCES camps(id) ON DELETE CASCADE,
	pseudonym     text NOT NULL,                  -- z. B. "TN-07"
	role          text NOT NULL,                  -- teilnehmende | leitende | kuechenteam | besuch
	age_band      text NOT NULL                   -- 6-10 | 11-14 | 15-17 | 18+
);

-- Allergien nur aus der kontrollierten Liste; keine Freitext-Gesundheitsdaten.
CREATE TABLE IF NOT EXISTS allergies (
	id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	person_id     uuid NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
	allergen      text NOT NULL,                  -- Key aus lib/allergens
	severity      text NOT NULL                   -- unvertraeglichkeit | allergie | anaphylaxie
);

-- Dokumentierte Einwilligung beim Erfassen (Kapitel 8).
CREATE TABLE IF NOT EXISTS consents (
	id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	camp_id           uuid NOT NULL REFERENCES camps(id) ON DELETE CASCADE,
	version           text NOT NULL,
	granted_at        timestamptz NOT NULL DEFAULT now(),
	confirmed_by_role text NOT NULL               -- z. B. "Lagerleitung", nie ein Personenname
);

CREATE INDEX IF NOT EXISTS idx_camps_deletion_due ON camps(deletion_due);
CREATE INDEX IF NOT EXISTS idx_persons_camp ON persons(camp_id);

-- ---------------------------------------------------------------------------
-- Phase 5b: gespeicherte Lager und einmalige Login-Links
-- Dieses Skript ist idempotent und darf jederzeit erneut laufen.
-- ---------------------------------------------------------------------------

-- Der gespeicherte Lagerzustand: Programm, Rahmen und Menüplan als JSON.
--
-- Bewusst ein Dokument statt normalisierter Tabellen: Was gespeichert wird,
-- ist exakt der Zustand, den der Browser hält. Eine Tabelle pro Teilaspekt
-- würde ihn bei jedem Speichern zerlegen und beim Laden wieder zusammenbauen,
-- und die Form ändert sich mit jeder neuen Planungsfunktion. Die Personen-
-- tabellen unten bleiben für eine spätere Einzelerfassung bestehen.
ALTER TABLE camps ADD COLUMN IF NOT EXISTS state jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE camps ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
-- Wann die Personendaten nach Ablauf entfernt wurden (Kapitel 8, 90 Tage).
ALTER TABLE camps ADD COLUMN IF NOT EXISTS purged_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_camps_account ON camps(account_id, updated_at DESC);

-- Login-Links sind einmalig verwendbar.
--
-- Der Token allein ist HMAC-signiert und 15 Minuten gültig; ohne diese Tabelle
-- liesse er sich in diesem Fenster beliebig oft einlösen. Wer eine Mail
-- abfängt oder im Verlauf eines geteilten Rechners findet, käme damit noch
-- Minuten später hinein. Eine Zeile pro Link schliesst das: eingelöst ist
-- eingelöst.
CREATE TABLE IF NOT EXISTS login_challenges (
	id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	email       text NOT NULL,
	expires_at  timestamptz NOT NULL,
	consumed_at timestamptz,
	created_at  timestamptz NOT NULL DEFAULT now()
);

-- Abgelaufene Links aufräumen (der Cleanup-Cron ruft das auf).
CREATE INDEX IF NOT EXISTS idx_login_challenges_expiry ON login_challenges(expires_at);

-- ---------------------------------------------------------------------------
-- Phase 5c: Passwort-Anmeldung und Google
-- ---------------------------------------------------------------------------

-- Passwort-Hash (scrypt, Parameter stecken im Wert selbst).
-- NULL bedeutet: dieses Konto meldet sich per Login-Link oder Google an.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS password_hash text;

-- Wann die Adresse bestaetigt wurde. Ein per Google oder Login-Link
-- angelegtes Konto ist sofort bestaetigt; eines mit Passwort erst, wenn der
-- Bestaetigungslink geklickt wurde.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS email_verified_at timestamptz;

-- Googles stabile Nutzer-Id ("sub"). Nicht die Adresse: die kann wechseln,
-- die sub nicht.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS google_sub text;
CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_google_sub
	ON accounts(google_sub) WHERE google_sub IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Phase 6: geteilte Lager
--
-- Ein Lager plant selten eine Person allein. Wie in eCamp laedt die Besitzerin
-- bestehende Konten per E-Mail dazu; wer dabei ist, sieht und bearbeitet das
-- Lager und kann als Verantwortliche fuer ein Menue eingetragen werden.
--
-- Bewusst nur bestehende Konten: eine Einladung an eine Adresse ohne Konto
-- muesste per Mail zugestellt werden, und ein unzustellbarer Versand saehe
-- hier aus wie ein erfolgreicher. Wer noch kein Konto hat, legt zuerst eines
-- an. Die Besitzerin bleibt in camps.account_id und ist die Einzige, die
-- loeschen und weitere Leute hinzufuegen darf.
-- ---------------------------------------------------------------------------

-- Rollen: wer darf weitere Leute dazunehmen?
--
--   leitung  — darf einladen und entfernen, wie die Besitzerin
--   kueche   — plant mit, laedt aber niemanden ein (Vorgabe)
--
-- Die Besitzerin steht nicht in dieser Tabelle; sie ist immer 'leitung'.
-- Mehr Stufen waere Buchhaltung: wer in der Kueche steht, sieht ohnehin
-- die Allergien, und ein Lager ohne Vertrauen teilt man gar nicht.
CREATE TABLE IF NOT EXISTS camp_members (
	camp_id    uuid NOT NULL REFERENCES camps(id) ON DELETE CASCADE,
	account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
	role       text NOT NULL DEFAULT 'kueche' CHECK (role IN ('leitung', 'kueche')),
	added_at   timestamptz NOT NULL DEFAULT now(),
	PRIMARY KEY (camp_id, account_id)
);

-- Fuer Datenbanken, die vor der Rolle angelegt wurden.
ALTER TABLE camp_members ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'kueche';

-- Fuer "welche Lager sehe ich?" — die Gegenrichtung zum Primaerschluessel.
CREATE INDEX IF NOT EXISTS idx_camp_members_account ON camp_members(account_id);

-- Anzeigename eines Kontos: Pfadiname oder Kuerzel, kein buergerlicher Name
-- (Kapitel 8). Ohne ihn zeigt die App den Teil der Adresse vor dem @, damit
-- eine Liste nie leer bleibt.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS display_name text;

-- ---------------------------------------------------------------------------
-- Einladungen an Adressen ohne Konto
-- ---------------------------------------------------------------------------
-- Bisher konnte nur dazugenommen werden, wer sich schon angemeldet hatte —
-- was bedeutete, dass man der Person zuerst von Hand schreiben musste, sie
-- solle sich registrieren. Jetzt geht die Mail von hier aus.
--
-- Eigene Tabelle statt einer Zeile in camp_members mit leerer account_id:
-- camp_members hat (camp_id, account_id) als Primaerschluessel, und eine
-- Einladung ist ohnehin etwas anderes als eine Mitgliedschaft. Angenommene
-- Einladungen wandern hinueber und werden hier geloescht.
--
-- Gespeichert wird nur der Hash des Schluessels, wie bei einem Passwort: wer
-- die Datenbank liest, soll damit kein Lager betreten koennen.
CREATE TABLE IF NOT EXISTS camp_invitations (
	id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	camp_id    uuid NOT NULL REFERENCES camps(id) ON DELETE CASCADE,
	email      text NOT NULL,
	role       text NOT NULL DEFAULT 'kueche' CHECK (role IN ('leitung', 'kueche')),
	key_hash   text NOT NULL UNIQUE,
	invited_by uuid REFERENCES accounts(id) ON DELETE SET NULL,
	created_at timestamptz NOT NULL DEFAULT now()
);

-- Eine offene Einladung pro Adresse und Lager; eine zweite ersetzt die erste.
CREATE UNIQUE INDEX IF NOT EXISTS idx_camp_invitations_unique
	ON camp_invitations(camp_id, lower(email));

-- Fuer "welche Einladungen warten auf mich?" nach der Registrierung.
CREATE INDEX IF NOT EXISTS idx_camp_invitations_email ON camp_invitations(lower(email));
