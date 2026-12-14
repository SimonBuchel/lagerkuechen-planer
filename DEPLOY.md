# Öffentlich bereitstellen (gratis, EU-Region)

Das Tool läuft ohne Login, Zahlung oder Datenbank. Für die Gratis-Bereitstellung
brauchst du nur ein Hosting. Empfohlen: **Vercel** (Gratis-Tarif), Region
**Frankfurt (fra1, EU)** – ist im Code bereits erzwungen (`vite.config.ts`).

> Env-Variablen sind **nicht** nötig. Login/Konto blenden sich automatisch aus,
> solange kein `AUTH_SECRET` gesetzt ist. Um Anmeldung und gespeicherte Lager
> zu aktivieren, siehe den Abschnitt am Ende dieser Datei.

## Variante A — über GitHub (am einfachsten)

1. Kostenloses Konto erstellen bei **github.com** und **vercel.com** (mit GitHub anmelden).
2. Repo zu GitHub pushen (im Projektordner):
   ```bash
   git remote add origin https://github.com/<dein-name>/lagerkuechen-planer.git
   git push -u origin main
   ```
3. In Vercel: **Add New… → Project → Import** dein Repo. Framework „SvelteKit“
   wird automatisch erkannt. Auf **Deploy** klicken.
4. Nach ~1 Minute bekommst du eine URL wie `lagerkuechen-planer.vercel.app`.
   Fertig – jede weitere `git push` deployt automatisch neu.

## Variante B — über die Vercel-CLI (ohne GitHub)

```bash
npm i -g vercel
vercel        # einmalig einloggen und Projekt anlegen
vercel --prod # Produktions-Deployment
```

## Hinweise

- **Lokaler Build auf Windows:** `npm run build` bricht am Schluss mit einem
  Symlink-Fehler ab (Windows-Rechte). Das ist nur lokal – **Vercel baust
  problemlos** auf Linux. Zum lokalen Nutzen genügt `npm run dev`.
- **Datenschutz:** Das PDF-Parsing läuft serverseitig in der EU-Region (fra1).
  Es wird nichts gespeichert.
- **Später Konten/Zahlung aktivieren:** die nötigen Env-Variablen stehen in
  `src/lib/server/env.ts`; Datenbank-Setup in `db/README.md`.
- **Direktimport aus eCamp (standardmässig aus):** Code und Tests sind fertig,
  aber `app.ecamp3.ch` blockiert serverseitige Zugriffe mit einem Bot-Schutz
  (403 + HTML-Seite). Wir umgehen das bewusst nicht. Sobald eCamp den Zugriff
  freigibt (Allowlist/API-Zugang), `ECAMP_DIRECT_IMPORT=1` setzen – dann
  erscheint die Karte «Direkt aus eCamp laden». Die Nutzer:in meldet sich mit
  dem eigenen eCamp-Login an; der Server reicht die Daten einmal weiter, hält
  nur die kurzlebige Sitzung in einem httpOnly-Cookie und speichert nie das
  Passwort. Für ein selbst gehostetes eCamp: `ECAMP_API_BASE` übersteuern.
- **KI-Menüplaner (optional):** Setze die Env-Variable `ANTHROPIC_API_KEY` (in
  Vercel unter _Settings → Environment Variables_). Dann erscheint im Menüplan
  der Knopf «✨ Smart-Plan (KI)», der die Auswahl von Claude nach Programm,
  Ernährung und Allergien optimieren lässt. Ohne Schlüssel bleibt der gratis,
  deterministische Regel-Planer aktiv – die App funktioniert vollständig ohne KI.
  Der Schlüssel liegt nur serverseitig und wird nie an den Browser gegeben.
- **Anderes Hosting:** Für einen eigenen Server statt Vercel `@sveltejs/adapter-node`
  verwenden; für Cloudflare Pages `@sveltejs/adapter-cloudflare` (dort ist die
  serverseitige PDF-Verarbeitung aber nicht garantiert).

---

# Anmeldung und gespeicherte Lager aktivieren

Ohne diese Schritte läuft die App als reiner Browser-Planer: alles funktioniert,
aber nichts wird auf dem Server gespeichert und niemand kann sich anmelden. Das
ist Absicht — die App sperrt niemanden aus, nur weil eine Variable fehlt.

Rechne mit etwa 15 Minuten. Alle drei Dienste haben ein kostenloses Kontingent,
das für ein Lager bei Weitem reicht.

## 1. Datenbank (Pflicht für gespeicherte Lager)

**Region EU oder Schweiz wählen** — Kapitel 8 verlangt das, und der Code geht
davon aus. Verschlüsselung at rest ist bei beiden Anbietern Standard.

- **Neon** (neon.tech) → neues Projekt, Region _Europe (Frankfurt)_
- oder **Supabase** (supabase.com) → neues Projekt, Region _Central EU (Frankfurt)_

Danach die Verbindungszeichenfolge kopieren. Bei Supabase die **Connection
Pooling**-Variante nehmen (Port 6543), nicht die direkte: Serverlose Funktionen
öffnen viele kurze Verbindungen, und das direkte Limit ist schnell erreicht.

Schema einspielen — ein Befehl, vom Projektordner aus:

```bash
DATABASE_URL="postgres://…" npm run db:setup
```

Das Skript ist wiederholbar und löscht nie etwas. Es zeigt am Ende die
angelegten Tabellen; erscheinen `accounts`, `camps` und `login_challenges`,
hat es funktioniert.

## 2. Variablen bei Vercel setzen

Projekt → **Settings → Environment Variables**, je für _Production_:

| Name              | Wert                                                 |
| ----------------- | ---------------------------------------------------- |
| `AUTH_SECRET`     | 32 zufällige Bytes, siehe unten                      |
| `DATABASE_URL`    | die Zeichenfolge aus Schritt 1                       |
| `PUBLIC_BASE_URL` | `https://<deine-domain>` — ohne Schrägstrich am Ende |

Einen Schlüssel erzeugen:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

`AUTH_SECRET` signiert die Login-Links und die Sitzungen. Wird er geändert,
sind alle Anmeldungen sofort ungültig — das ist der Notausschalter, falls je
etwas durchsickert. Er gehört nie ins Repository.

Nach dem Setzen **neu deployen** (Deployments → ⋯ → Redeploy). Variablen
greifen erst im nächsten Build.

## 3. Mailversand (Pflicht, damit Login-Links ankommen)

Ohne Mail-Schlüssel schreibt der Server den Link ins Log statt ihn zu
verschicken. Zum Ausprobieren reicht das, für echte Nutzer nicht.

- **Resend** (resend.com) → API-Key erstellen, Absenderdomain verifizieren
- Variablen: `RESEND_API_KEY` und `MAIL_FROM` (z. B. `lager@deine-domain.ch`)

## 4. Prüfen

```bash
curl https://<deine-domain>/api/health
```

Erwartet:

```json
{ "ready": true, "database": "ok", "auth": true, "mail": true }
```

| `database`       | Bedeutung                                                      |
| ---------------- | -------------------------------------------------------------- |
| `ok`             | Verbindung steht, Schema ist da                                |
| `not-configured` | `DATABASE_URL` fehlt oder der Build ist älter als die Variable |
| `no-schema`      | Verbindung steht, aber `npm run db:setup` fehlt noch           |
| `unreachable`    | Zeichenfolge falsch, oder die Datenbank schläft/blockt         |

Sobald `auth` auf `true` steht, verlangt die Startseite eine Anmeldung. Vorher
bleibt sie offen — sonst käme niemand mehr hinein, auch du nicht.

## 5. Automatische Löschung einschalten (Kapitel 8)

Die 90-Tage-Löschung läuft nicht von selbst, sondern über einen täglichen
Aufruf. In `vercel.json`:

```json
{ "crons": [{ "path": "/api/cron/cleanup", "schedule": "0 3 * * *" }] }
```

Zusätzlich die Variable **`CRON_SECRET`** setzen — Vercel schickt sie als
`Authorization: Bearer …` mit, und ohne sie kommt der Aufruf ungesichert an
und wird abgewiesen. Derselbe Wert wie `AUTH_SECRET` ist in Ordnung; ist
`CRON_SECRET` nicht gesetzt, nimmt der Code ohnehin `AUTH_SECRET`.

Prüfen lässt sich das von Hand:

```bash
curl -H "Authorization: Bearer <dein-secret>" https://<deine-domain>/api/cron/cleanup
```

Eine Löschfrist, die davon abhängt, dass jemand die App öffnet, ist keine
Frist.

## Anmeldung: E-Mail + Passwort und Google

Seit dem 14.12.2026 ist die Anmeldung wie bei eCamp aufgebaut: E-Mail und
Passwort, daneben «Mit Google anmelden». Den Login-Link gibt es nicht mehr als
Anmeldeweg — er lebt nur noch als Passwort-Reset weiter.

**Wichtig:** Das Schema hat drei neue Spalten. `npm run db:setup` nochmals
laufen lassen; es ist wiederholbar und löscht nichts.

### Ohne Datenbank geht gar nichts mehr

Passwörter brauchen einen Ort für den Hash. Ohne `DATABASE_URL` sagt die
Anmeldeseite das offen und lässt niemanden herein. Zuvor sprang die App auf
den Login-Link zurück; das geht jetzt nicht mehr.

### «Mit Google anmelden» einrichten

Der Knopf wird nur gezeigt, wenn beide Hälften gesetzt sind — sonst erscheint
er gar nicht, statt zu erscheinen und nicht zu funktionieren.

1. In der [Google Cloud Console](https://console.cloud.google.com/) ein Projekt
   wählen, dann **APIs & Dienste → Anmeldedaten → OAuth-Client-ID erstellen**.
2. Typ **Webanwendung**.
3. Als **autorisierte Weiterleitungs-URI** exakt eintragen:
   `https://DEINE-DOMAIN/auth/google/callback`
   Muss zeichengenau stimmen, sonst weist Google die Anmeldung ab.
4. Client-ID und Client-Geheimnis bei Vercel setzen:

| Variable               | Wert                           |
| ---------------------- | ------------------------------ |
| `GOOGLE_CLIENT_ID`     | `….apps.googleusercontent.com` |
| `GOOGLE_CLIENT_SECRET` | das Geheimnis aus der Konsole  |

Angefragt wird nur `openid email`. Name, Bild und Kontakte gehen die App
nichts an, und Kapitel 8 speichert ohnehin keine Klarnamen.

#### Stand der produktiven Einrichtung (14.12.2026)

Google-Cloud-Projekt `lagerkuechen-planer`, Zustimmungsbildschirm als
**Extern** konfiguriert, OAuth-Client `Lagerkuechen-Planer Web` mit der
Weiterleitungs-URI `https://lagerkuechen-planer.vercel.app/auth/google/callback`.
`GOOGLE_CLIENT_ID` und `GOOGLE_CLIENT_SECRET` stehen bei Vercel in Production.

Der Zustimmungsbildschirm steht im Status **Test**. Das heisst: nur Adressen,
die unter _Zielgruppe → Testnutzer_ eingetragen sind, kommen durch — maximal
100 über die gesamte Lebensdauer der App.

Veröffentlichen geht erst mit einer **eigenen Domain**. Google verlangt dafür
auf der Branding-Seite Startseite, Datenschutzerklärung und Nutzungsbedingungen
sowie eine _autorisierte Domain_, und eine autorisierte Domain muss in der
Google Search Console auf uns verifiziert sein. `vercel.app` gehört Vercel und
lässt sich nicht verifizieren. Solange die App unter `*.vercel.app` läuft,
bleibt sie also im Testmodus; die Anmeldung funktioniert dort vollständig, nur
eben für eingetragene Adressen.

### Warum kein Code von eCamp übernommen wurde

eCamp3 steht unter **AGPL-3.0**. Paragraf 13 greift ausdrücklich bei Software,
die über ein Netzwerk benutzt wird: Wer AGPL-Code übernimmt, muss das ganze
Werk unter AGPL stellen und jedem Nutzer den Quelltext anbieten. Für eine App
mit Stripe-Abo wäre das eine weitreichende Entscheidung. Übernommen wurden
darum nur Aufbau und Verhalten der Seiten; jede Zeile Code ist selbst
geschrieben.

### Wenn Port 5432 blockiert ist

In manchen Firmennetzen wird ausgehendes PostgreSQL (Port 5432) verworfen.
Das sieht aus wie ein Datenbankproblem, ist aber keines: Die TCP-Verbindung
öffnet in Millisekunden und wird dann mitten im Handschlag zurückgesetzt.

`npm run db:setup` fängt das ab und spielt das Schema im zweiten Anlauf über
Neons HTTPS-Endpunkt auf Port 443 ein. Nur für diese einmalige Einrichtung —
die App selbst spricht immer normales PostgreSQL, und Vercel hat die
Blockade nicht.

### Gepoolt oder direkt?

Bei Vercel steht die **gepoolte** Verbindung (`…-pooler.…`). Serverlose
Funktionen starten viele kurze Instanzen und würden die Verbindungen einer
direkten Verbindung erschöpfen. `prepare: false` in `src/lib/server/db.ts` ist
dafür Pflicht — PgBouncer im Transaktionsmodus kann keine Prepared Statements.
`channel_binding=require` muss aus der Zeichenfolge raus, das kann der Pooler
ebenfalls nicht.

Für `db:setup` dagegen die **direkte** Verbindung nehmen: Das Schema läuft in
einer Transaktion.
