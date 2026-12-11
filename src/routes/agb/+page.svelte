<script lang="ts">
	import { resolve } from '$app/paths';
</script>

<svelte:head><title>Nutzungsbedingungen – Lagerküchen-Planer</title></svelte:head>

<div class="mx-auto max-w-3xl px-4">
	<div class="ec-card prose max-w-none p-8 prose-headings:font-semibold">
		<div class="mb-6 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
			<strong>Entwurf.</strong> Vorlage – vor dem Einsatz juristisch prüfen lassen.
		</div>

		<h1>Nutzungsbedingungen</h1>

		<h2>1. Leistung</h2>
		<p>
			Der Lagerküchen-Planer unterstützt bei Menüplanung, Mengen, Einkauf und Küchendossier für
			Lager. Er ersetzt keine Ernährungsberatung und keine ärztliche Abklärung.
		</p>

		<h2>2. Verantwortung für Allergien</h2>
		<p>
			Die vom Tool erzeugten Allergen-Hinweise sind eine Hilfe, keine Garantie. Die Verantwortung
			für die tatsächliche Verpflegung – insbesondere bei Anaphylaxie, Kreuzkontamination und
			Notfallmedikation – liegt vollständig bei der Lagerleitung. Rücksprache mit den Eltern bzw.
			Erziehungsberechtigten ist zwingend.
		</p>

		<h2>3. Rezepte</h2>
		<p>
			Zutatenmengen sind Richtwerte. Die Zubereitungstexte sind eigene, kurze Anleitungen; sie
			stammen nicht aus fremden Kochbüchern oder Websites.
		</p>

		<h2>4. Haftungsausschluss</h2>
		<p>
			Wir haften nicht für Schäden aus der Nutzung des Tools, soweit gesetzlich zulässig.
			Insbesondere wird keine Gewähr für Vollständigkeit oder Richtigkeit der Mengen-, Allergen- und
			Budgetberechnungen übernommen.
		</p>

		<h2>5. Preise &amp; Zahlung</h2>
		<p>
			Kostenpflichtige Funktionen werden vor dem Kauf ausgewiesen. Zahlung über Stripe (Karte/TWINT)
			oder QR-Rechnung.
		</p>

		<h2>6. Datenschutz</h2>
		<p>Es gilt die <a href={resolve('/datenschutz')}>Datenschutzerklärung</a>.</p>

		<h2>7. Änderungen</h2>
		<p>Wir können diese Bedingungen anpassen; die jeweils aktuelle Fassung gilt.</p>
	</div>
</div>
