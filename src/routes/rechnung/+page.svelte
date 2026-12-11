<script lang="ts">
	import QRCode from 'qrcode';
	import {
		buildQrBillPayload,
		formatReference,
		isValidIBAN,
		qrReference,
		type QrBill
	} from '$lib/billing/qrbill';

	let iban = $state('CH93 0076 2011 6238 5295 7');
	let creditorName = $state('Pfadi Musterlager');
	let amount = $state(60);
	let referenceRaw = $state('313947143000901');
	let message = $state('Lager-Abo 2026');

	const bill = $derived.by<QrBill>(() => ({
		iban,
		creditor: {
			name: creditorName,
			street: 'Postgasse',
			buildingNumber: '1',
			postalCode: '3000',
			town: 'Bern',
			country: 'CH'
		},
		amount,
		currency: 'CHF',
		referenceType: 'QRR',
		reference: referenceRaw
	}));

	const payloadOrError = $derived.by(() => {
		try {
			return {
				payload: buildQrBillPayload(bill),
				reference: qrReference(referenceRaw),
				error: null
			};
		} catch (e) {
			return { payload: null, reference: null, error: (e as Error).message };
		}
	});

	/**
	 * The QR code as a data URL rather than inline SVG markup.
	 *
	 * The library only ever emits generated paths, so injecting its SVG was not
	 * actually exploitable — but an `{@html}` in the page is a standing invitation
	 * for the next person to put something user-controlled through it. An
	 * `<img src=…>` cannot execute anything, and it needs no CSP exception
	 * beyond `img-src data:`.
	 */
	let qrDataUrl = $state('');
	$effect(() => {
		const payload = payloadOrError.payload;
		if (!payload) {
			qrDataUrl = '';
			return;
		}
		let cancelled = false;
		QRCode.toDataURL(payload, { errorCorrectionLevel: 'M', margin: 1, width: 448 })
			.then((url) => {
				if (!cancelled) qrDataUrl = url;
			})
			.catch(() => {
				if (!cancelled) qrDataUrl = '';
			});
		// A newer payload must win even if an older render resolves later.
		return () => {
			cancelled = true;
		};
	});
</script>

<svelte:head><title>QR-Rechnung – Lagerküchen-Planer</title></svelte:head>

<div class="mx-auto max-w-3xl px-4">
	<div class="ec-card p-8">
		<h1 class="text-2xl font-semibold tracking-tight text-white">QR-Rechnung</h1>
		<p class="mt-1 text-sm text-white/75">
			Schweizer QR-Rechnung als Alternative zu Stripe/TWINT. Die Felder erzeugen live den
			QR-Code-Inhalt nach Swiss-QR-Bill-Spezifikation.
		</p>

		<div class="mt-6 grid gap-6 md:grid-cols-2">
			<div class="space-y-3">
				<label class="block text-sm"
					>IBAN / QR-IBAN
					<input class="mt-0.5 w-full rounded border-gray-300" bind:value={iban} />
					{#if !isValidIBAN(iban)}<span class="text-xs text-red-600">Ungültige IBAN</span>{/if}
				</label>
				<label class="block text-sm"
					>Zahlungsempfänger
					<input class="mt-0.5 w-full rounded border-gray-300" bind:value={creditorName} />
				</label>
				<label class="block text-sm"
					>Betrag CHF
					<input
						type="number"
						min="0"
						step="0.05"
						class="mt-0.5 w-full rounded border-gray-300"
						bind:value={amount}
					/>
				</label>
				<label class="block text-sm"
					>Referenz (Ziffern)
					<input class="mt-0.5 w-full rounded border-gray-300" bind:value={referenceRaw} />
					{#if payloadOrError.reference}
						<span class="text-xs text-gray-500"
							>QRR: {formatReference(payloadOrError.reference)}</span
						>
					{/if}
				</label>
				<label class="block text-sm"
					>Mitteilung
					<input class="mt-0.5 w-full rounded border-gray-300" bind:value={message} />
				</label>
			</div>

			<div class="flex flex-col items-center justify-start">
				{#if payloadOrError.error}
					<p class="text-sm text-red-600">{payloadOrError.error}</p>
				{:else if qrDataUrl}
					<img class="h-56 w-56" src={qrDataUrl} alt="QR-Code der Einzahlung" />
					<p class="mt-2 text-center text-xs text-gray-500">
						Empfänger {creditorName} · CHF {amount.toFixed(2)}
					</p>
				{/if}
			</div>
		</div>

		<p class="mt-8 text-xs text-gray-400">
			Hinweis: Dies rendert den QR-Bill-Datenstring. Für einen amtlich konformen Einzahlungsschein
			fehlen noch das Schweizerkreuz-Overlay und das A6-Zahlteil-Layout – ein Feinschliff für
			später.
		</p>
	</div>
</div>
