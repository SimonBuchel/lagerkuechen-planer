<script lang="ts">
	import { resolve } from '$app/paths';
</script>

<svelte:head><title>Datenschutz – Lagerküchen-Planer</title></svelte:head>

<div class="mx-auto max-w-3xl px-4">
	<div class="ec-card prose max-w-none p-8 prose-headings:font-semibold">
		<div class="mb-6 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
			<strong>Entwurf.</strong> Diese Texte sind Vorlagen und müssen vor dem produktiven Einsatz juristisch
			geprüft und mit den echten Betreiberangaben ergänzt werden. Platzhalter in «spitzen Klammern».
		</div>

		<h1>Datenschutzerklärung</h1>
		<p>
			Betreiber: «[Vereins-/Firmenname]», «[Adresse]», «[Kontakt-E-Mail]» (nachfolgend «wir»). Wir
			bearbeiten Personendaten nach dem revidierten Schweizer Datenschutzgesetz (revDSG).
		</p>

		<h2>Welche Daten wir bearbeiten</h2>
		<ul>
			<li>Konto: E-Mail-Adresse (für den Login per Magic Link).</li>
			<li>
				Lagerdaten: Personengruppen, Ernährungsformen und Allergien. Allergien werden nur
				<strong>pseudonymisiert</strong> erfasst (z. B. «TN-07») und aus einer kontrollierten
				Allergenliste – <strong>keine Klarnamen, keine Freitext-Gesundheitsdaten</strong>.
			</li>
			<li>Zahlungsabwicklung über Stripe (inkl. TWINT). Wir speichern keine Kartendaten.</li>
		</ul>

		<h2>Gesundheitsdaten &amp; Minderjährige</h2>
		<p>
			Allergiedaten sind besonders schützenswerte Personendaten und betreffen meist Minderjährige.
			Die Erfassung erfolgt nur mit dokumentierter Einwilligung. Die Zuordnung von Pseudonym zu
			Klarname bleibt bei der Lagerleitung auf Papier und wird nicht im System gespeichert.
		</p>

		<h2>Aufbewahrung &amp; automatische Löschung</h2>
		<p>
			Personendaten eines Lagers werden <strong>90 Tage nach Lagerende automatisch gelöscht</strong
			>, mit einer Vorwarnung per E-Mail. Rezepte und Vorlagen bleiben erhalten.
		</p>

		<h2 id="export">Auskunft &amp; Datenexport</h2>
		<p>
			Du kannst jederzeit eine Kopie deiner Daten anfordern. Schreibe an «[Kontakt-E-Mail]» oder
			nutze die Exportfunktion im <a href={resolve('/konto')}>Konto</a>.
		</p>

		<h2 id="loeschen">Löschung</h2>
		<p>
			Du kannst dein Konto und deine Daten jederzeit löschen lassen – im <a href={resolve('/konto')}
				>Konto</a
			>
			oder per E-Mail an «[Kontakt-E-Mail]».
		</p>

		<h2>Hosting</h2>
		<p>
			Die Daten werden in einer Region in der Schweiz oder der EU gehostet, verschlüsselt at rest.
		</p>

		<h2>Deine Rechte</h2>
		<p>
			Auskunft, Berichtigung, Löschung, Widerspruch. Zuständige Behörde: Eidgenössischer
			Datenschutz- und Öffentlichkeitsbeauftragter (EDÖB).
		</p>
	</div>
</div>
