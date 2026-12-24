<script lang="ts">
	import type { Signal } from '$lib/types/signal';
	import type { DerivativesData, TimeframeAnalysis } from '$lib/types/market';
	import { formatPrice } from '$lib/utils';
	import { X, CheckCircle2, AlertCircle, XCircle } from 'lucide-svelte';

	let {
		isOpen = $bindable(false),
		signal = null,
		derivatives = null,
		mtfAnalysis = []
	}: {
		isOpen: boolean;
		signal: Signal | null;
		derivatives: DerivativesData | null;
		mtfAnalysis: TimeframeAnalysis[];
	} = $props();

	let checkedNews = $state(false);
	let checkedOrderType = $state(false);
	let checkedRiskBudget = $state(false);

	let h1 = $derived(mtfAnalysis.find((m) => m.timeframe === '1h'));
	let h4 = $derived(mtfAnalysis.find((m) => m.timeframe === '4h'));
	let isMtfAligned = $derived(
		signal &&
			h1 &&
			h4 &&
			((signal.direction === 'LONG' && h1.bias === 'BULLISH' && h4.bias === 'BULLISH') ||
				(signal.direction === 'SHORT' && h1.bias === 'BEARISH' && h4.bias === 'BEARISH'))
	);

	let isRrAcceptable = $derived(signal ? signal.riskReward >= 1.5 : false);
	let isRrStrong = $derived(signal ? signal.riskReward >= 2.0 : false);
	let hasValidSl = $derived(signal ? signal.stopLoss > 0 && signal.entry > 0 : false);
	let isHighQuality = $derived(signal ? signal.score >= 70 : false);
	let isFundingHealthy = $derived(derivatives ? Math.abs(derivatives.fundingRate) < 0.0005 : true);

	let passedCount = $derived(
		(isMtfAligned ? 1 : 0) +
			(isRrAcceptable ? 1 : 0) +
			(hasValidSl ? 1 : 0) +
			(isHighQuality ? 1 : 0) +
			(isFundingHealthy ? 1 : 0) +
			(checkedNews ? 1 : 0) +
			(checkedOrderType ? 1 : 0) +
			(checkedRiskBudget ? 1 : 0)
	);

	let totalChecks = 8;
	let isReady = $derived(
		passedCount >= 7 && (signal?.direction === 'LONG' || signal?.direction === 'SHORT')
	);

	let autoChecks = $derived([
		{
			label: 'Arah timeframe 1h dan 4h searah',
			detail: isMtfAligned
				? `Keduanya mendukung posisi ${signal?.direction}.`
				: 'Arah antar timeframe masih campuran atau berlawanan.',
			state: isMtfAligned ? 'pass' : 'warn'
		},
		{
			label: 'Rasio Risk : Reward layak',
			detail: `Rasio saat ini 1 : ${signal?.riskReward ?? 0} (minimal 1 : 1.5).`,
			state: isRrStrong ? 'pass' : isRrAcceptable ? 'warn' : 'fail'
		},
		{
			label: 'Batas Stop Loss sudah jelas',
			detail: hasValidSl
				? `SL terpasang di $${formatPrice(signal?.stopLoss)}.`
				: 'Belum ada harga Stop Loss pada sinyal ini.',
			state: hasValidSl ? 'pass' : 'fail'
		},
		{
			label: 'Skor kualitas memenuhi batas',
			detail: `Skor ${signal?.score ?? 0} dari 100 (target minimal 70).`,
			state: isHighQuality ? 'pass' : 'warn'
		},
		{
			label: 'Funding rate masih wajar',
			detail: isFundingHealthy
				? `Funding ${(derivatives ? derivatives.fundingRate * 100 : 0).toFixed(4)}%, belum terlalu padat.`
				: 'Funding tinggi, waspadai pergerakan berlawanan mendadak.',
			state: isFundingHealthy ? 'pass' : 'fail'
		}
	] as const);
</script>

{#if isOpen}
	<div
		class="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4"
		onclick={(e) => {
			if (e.target === e.currentTarget) isOpen = false;
		}}
		onkeydown={(e) => {
			if (e.key === 'Escape') isOpen = false;
		}}
		role="dialog"
		tabindex="-1"
		aria-modal="true"
		aria-label="Checklist sebelum masuk posisi"
	>
		<div
			class="flex w-full max-w-lg flex-col overflow-hidden rounded-t-[24px] border border-white/[0.1] bg-[#1c1c1e] text-[#f5f5f7] shadow-2xl sm:rounded-[24px]"
		>
			<!-- Header -->
			<div class="flex items-center justify-between px-5 pt-5 pb-3">
				<div>
					<div class="flex items-center gap-2">
						<h3 class="text-[18px] font-bold tracking-tight text-white">Checklist trade</h3>
						{#if signal?.direction === 'LONG' || signal?.direction === 'SHORT'}
							<span
								class="rounded-full px-2 py-0.5 text-[11px] font-semibold {signal.direction ===
								'LONG'
									? 'bg-[#30d158]/15 text-[#30d158]'
									: 'bg-[#ff453a]/15 text-[#ff453a]'}"
							>
								{signal.direction}
							</span>
						{/if}
					</div>
					<p class="mt-0.5 text-[12px] text-[#8e8e93]">
						{signal?.symbol || 'Pair aktif'} · {passedCount} dari {totalChecks} poin terpenuhi
					</p>
				</div>

				<button
					type="button"
					onclick={() => (isOpen = false)}
					class="flex h-8 w-8 items-center justify-center rounded-full bg-[#2c2c2e] text-[#98989d] transition-colors hover:bg-[#3a3a3c] hover:text-white focus-visible:ring-2 focus-visible:ring-[#0a84ff] focus-visible:outline-none"
					aria-label="Tutup checklist"
				>
					<X class="h-4 w-4" aria-hidden="true" />
				</button>
			</div>

			<!-- Body -->
			<div class="flex max-h-[75dvh] flex-col gap-4 overflow-y-auto px-5 pb-5">
				<!-- Verdict Banner -->
				<div
					class="flex items-center gap-3 rounded-2xl p-4 {isReady
						? 'bg-[#30d158]/12 text-[#30d158]'
						: 'bg-[#ffd60a]/12 text-[#ffd60a]'}"
				>
					{#if isReady}
						<CheckCircle2 class="h-5 w-5 shrink-0" aria-hidden="true" />
						<div class="text-[13px] leading-snug">
							<div class="font-semibold">Siap ditinjau untuk eksekusi</div>
							<div class="mt-0.5 text-[12px] opacity-85">
								Hampir semua cek otomatis dan manual sudah hijau.
							</div>
						</div>
					{:else}
						<AlertCircle class="h-5 w-5 shrink-0" aria-hidden="true" />
						<div class="text-[13px] leading-snug">
							<div class="font-semibold">Belum semua syarat terpenuhi</div>
							<div class="mt-0.5 text-[12px] opacity-85">
								Periksa kembali poin yang masih kuning atau merah sebelum membuka posisi.
							</div>
						</div>
					{/if}
				</div>

				<!-- Progress Bar -->
				<div class="h-1.5 w-full overflow-hidden rounded-full bg-[#141416]">
					<div
						class="h-full rounded-full transition-all duration-300 {isReady
							? 'bg-[#30d158]'
							: 'bg-[#0a84ff]'}"
						style="width: {(passedCount / totalChecks) * 100}%"
					></div>
				</div>

				<!-- Automatic Checks -->
				<div class="flex flex-col gap-2">
					<span class="px-1 text-[12px] font-medium text-[#8e8e93]">Pengecekan otomatis</span>
					<div class="divide-y divide-white/[0.06] rounded-2xl bg-[#141416] px-4">
						{#each autoChecks as item (item.label)}
							<div class="flex items-start justify-between gap-3 py-3">
								<div>
									<div class="text-[13px] font-medium text-white">{item.label}</div>
									<div class="mt-0.5 text-[12px] text-[#8e8e93]">{item.detail}</div>
								</div>
								{#if item.state === 'pass'}
									<CheckCircle2 class="mt-0.5 h-4 w-4 shrink-0 text-[#30d158]" aria-label="Lulus" />
								{:else if item.state === 'warn'}
									<AlertCircle
										class="mt-0.5 h-4 w-4 shrink-0 text-[#ffd60a]"
										aria-label="Perlu perhatian"
									/>
								{:else}
									<XCircle class="mt-0.5 h-4 w-4 shrink-0 text-[#ff453a]" aria-label="Gagal" />
								{/if}
							</div>
						{/each}
					</div>
				</div>

				<!-- Manual Checks -->
				<div class="flex flex-col gap-2">
					<span class="px-1 text-[12px] font-medium text-[#8e8e93]">Konfirmasi manual</span>
					<div class="divide-y divide-white/[0.06] rounded-2xl bg-[#141416] px-4">
						<label class="flex cursor-pointer items-start gap-3 py-3 select-none">
							<input
								type="checkbox"
								bind:checked={checkedNews}
								class="mt-0.5 h-4 w-4 rounded border-white/20 bg-[#2c2c2e] text-[#0a84ff] focus:ring-[#0a84ff]"
							/>
							<div>
								<div class="text-[13px] font-medium text-white">Cek jadwal berita besar</div>
								<div class="mt-0.5 text-[12px] text-[#8e8e93]">
									Tidak ada rilis CPI, FOMC, atau unlock token besar dalam 1 sampai 2 jam ke depan.
								</div>
							</div>
						</label>

						<label class="flex cursor-pointer items-start gap-3 py-3 select-none">
							<input
								type="checkbox"
								bind:checked={checkedOrderType}
								class="mt-0.5 h-4 w-4 rounded border-white/20 bg-[#2c2c2e] text-[#0a84ff] focus:ring-[#0a84ff]"
							/>
							<div>
								<div class="text-[13px] font-medium text-white">
									Masuk di zona yang direncanakan
								</div>
								<div class="mt-0.5 text-[12px] text-[#8e8e93]">
									Tidak mengejar candle panjang dengan market order secara impulsif.
								</div>
							</div>
						</label>

						<label class="flex cursor-pointer items-start gap-3 py-3 select-none">
							<input
								type="checkbox"
								bind:checked={checkedRiskBudget}
								class="mt-0.5 h-4 w-4 rounded border-white/20 bg-[#2c2c2e] text-[#0a84ff] focus:ring-[#0a84ff]"
							/>
							<div>
								<div class="text-[13px] font-medium text-white">Ukuran posisi sudah dihitung</div>
								<div class="mt-0.5 text-[12px] text-[#8e8e93]">
									Kerugian maksimal bila terkena Stop Loss tidak melebihi 1% sampai 2% modal.
								</div>
							</div>
						</label>
					</div>
				</div>
			</div>

			<!-- Footer -->
			<div class="flex items-center justify-between border-t border-white/[0.06] px-5 py-3.5">
				<span class="text-[11px] text-[#8e8e93]">Jika ragu, tunggu setup berikutnya</span>
				<button
					type="button"
					onclick={() => (isOpen = false)}
					class="rounded-full bg-[#0a84ff] px-4 py-1.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#0071e3]"
				>
					Tutup
				</button>
			</div>
		</div>
	</div>
{/if}
