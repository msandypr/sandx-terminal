<script lang="ts">
	import { onMount } from 'svelte';
	import { formatPrice } from '$lib/utils';
	import { X, ShieldCheck, AlertTriangle, Copy, Check } from 'lucide-svelte';

	let {
		isOpen = $bindable(false),
		symbol = 'BTCUSDT',
		direction = 'LONG',
		entry = 0,
		stopLoss = 0,
		takeProfit = 0
	}: {
		isOpen: boolean;
		symbol: string;
		direction: 'LONG' | 'SHORT' | string;
		entry: number;
		stopLoss: number;
		takeProfit: number;
	} = $props();

	let accountEquity = $state(1000);
	let riskPercent = $state(1.0);
	let copied = $state(false);

	onMount(() => {
		try {
			const savedEquity = localStorage.getItem('sandx_account_equity');
			if (savedEquity) accountEquity = parseFloat(savedEquity) || 1000;

			const savedRisk = localStorage.getItem('sandx_risk_percent');
			if (savedRisk) riskPercent = parseFloat(savedRisk) || 1.0;
		} catch {
			// Ignore blocked localStorage.
		}
	});

	function savePreferences() {
		try {
			localStorage.setItem('sandx_account_equity', accountEquity.toString());
			localStorage.setItem('sandx_risk_percent', riskPercent.toString());
		} catch {
			// Ignore storage quota or private-mode failures.
		}
	}

	function handleEquityChange(e: Event) {
		const val = parseFloat((e.target as HTMLInputElement).value) || 0;
		accountEquity = Math.max(0, val);
		savePreferences();
	}

	function handleRiskChange(val: number) {
		riskPercent = val;
		savePreferences();
	}

	let coinLabel = $derived(symbol.replace('USDT', ''));
	let riskAmountUsd = $derived(accountEquity * (riskPercent / 100));
	let stopDistanceUsd = $derived(Math.abs(entry - stopLoss));
	let stopDistancePercent = $derived(entry > 0 ? (stopDistanceUsd / entry) * 100 : 0);

	let positionSizeUsd = $derived(
		stopDistancePercent > 0 ? riskAmountUsd / (stopDistancePercent / 100) : 0
	);
	let positionQtyCoin = $derived(entry > 0 ? positionSizeUsd / entry : 0);
	let effectiveLeverage = $derived(accountEquity > 0 ? positionSizeUsd / accountEquity : 0);

	let targetDistanceUsd = $derived(Math.abs(takeProfit - entry));
	let targetProfitUsd = $derived(positionQtyCoin * targetDistanceUsd);
	let calculatedRr = $derived(stopDistanceUsd > 0 ? targetDistanceUsd / stopDistanceUsd : 0);

	let leverageStatus = $derived(
		effectiveLeverage <= 3
			? {
					label: 'Aman untuk swing',
					detail: 'Leverage rendah dan ruang napas lebih longgar.',
					tone: 'bg-[#30d158]/12 text-[#30d158]'
				}
			: effectiveLeverage <= 8
				? {
						label: 'Moderat (intraday)',
						detail: 'Pastikan Stop Loss terpasang di exchange.',
						tone: 'bg-[#ffd60a]/12 text-[#ffd60a]'
					}
				: {
						label: 'Leverage tinggi',
						detail: 'Rawan tersapu likuidasi saat volatilitas naik.',
						tone: 'bg-[#ff453a]/12 text-[#ff453a]'
					}
	);

	function copyPositionSize() {
		navigator.clipboard.writeText(positionQtyCoin.toFixed(4));
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}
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
		aria-label="Hitung ukuran posisi"
	>
		<div
			class="flex w-full max-w-md flex-col overflow-hidden rounded-t-[24px] border border-white/[0.1] bg-[#1c1c1e] text-[#f5f5f7] shadow-2xl sm:rounded-[24px]"
		>
			<!-- Header -->
			<div class="flex items-center justify-between px-5 pt-5 pb-3">
				<div>
					<div class="flex items-center gap-2">
						<h3 class="text-[18px] font-bold tracking-tight text-white">Hitung posisi</h3>
						<span
							class="rounded-full px-2 py-0.5 text-[11px] font-semibold {direction === 'LONG'
								? 'bg-[#30d158]/15 text-[#30d158]'
								: 'bg-[#ff453a]/15 text-[#ff453a]'}"
						>
							{direction}
						</span>
					</div>
					<p class="mt-0.5 text-[12px] text-[#8e8e93]">{symbol}</p>
				</div>

				<button
					type="button"
					onclick={() => (isOpen = false)}
					class="flex h-8 w-8 items-center justify-center rounded-full bg-[#2c2c2e] text-[#98989d] transition-colors hover:bg-[#3a3a3c] hover:text-white focus-visible:ring-2 focus-visible:ring-[#0a84ff] focus-visible:outline-none"
					aria-label="Tutup kalkulator posisi"
				>
					<X class="h-4 w-4" aria-hidden="true" />
				</button>
			</div>

			<!-- Body -->
			<div class="flex max-h-[75dvh] flex-col gap-4 overflow-y-auto px-5 pb-5">
				<!-- Primary Result Hero -->
				<div class="flex flex-col gap-3 rounded-2xl bg-[#141416] p-4">
					<div class="flex items-start justify-between gap-2">
						<div>
							<div class="text-[12px] text-[#8e8e93]">Ukuran posisi yang disarankan</div>
							<div class="mt-1 text-[28px] leading-tight font-bold text-white tabular-nums">
								${positionSizeUsd.toLocaleString(undefined, {
									minimumFractionDigits: 2,
									maximumFractionDigits: 2
								})}
							</div>
							<div class="mt-0.5 text-[13px] font-medium text-[#64d2ff] tabular-nums">
								{positionQtyCoin.toFixed(4)}
								{coinLabel}
							</div>
						</div>

						<button
							type="button"
							onclick={copyPositionSize}
							class="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#2c2c2e] px-3 py-1.5 text-[12px] font-medium text-[#f5f5f7] transition-colors hover:bg-[#3a3a3c]"
						>
							{#if copied}
								<Check class="h-3.5 w-3.5 text-[#30d158]" aria-hidden="true" />
								<span class="text-[#30d158]">Tersalin</span>
							{:else}
								<Copy class="h-3.5 w-3.5" aria-hidden="true" />
								<span>Salin qty</span>
							{/if}
						</button>
					</div>

					<div
						class="grid grid-cols-2 divide-x divide-white/[0.06] border-t border-white/[0.06] pt-3"
					>
						<div class="pr-3">
							<div class="text-[11px] text-[#8e8e93]">Rugi maksimal (SL)</div>
							<div class="mt-0.5 text-[14px] font-semibold text-[#ff453a] tabular-nums">
								-${riskAmountUsd.toFixed(2)} ({riskPercent}%)
							</div>
						</div>
						<div class="pl-3">
							<div class="text-[11px] text-[#8e8e93]">Target untung (TP)</div>
							<div class="mt-0.5 text-[14px] font-semibold text-[#30d158] tabular-nums">
								+${targetProfitUsd.toFixed(2)} ({calculatedRr.toFixed(1)}R)
							</div>
						</div>
					</div>
				</div>

				<!-- Inputs -->
				<div class="flex flex-col gap-3 rounded-2xl bg-[#141416] p-4">
					<label class="flex items-center justify-between gap-3">
						<span class="text-[13px] text-[#d1d1d6]">Modal akun (USD)</span>
						<input
							type="number"
							value={accountEquity}
							oninput={handleEquityChange}
							min="10"
							step="100"
							class="w-32 rounded-xl border-0 bg-[#2c2c2e] px-3 py-1.5 text-right text-[14px] font-semibold text-white tabular-nums focus:ring-2 focus:ring-[#0a84ff] focus:outline-none"
						/>
					</label>

					<div class="border-t border-white/[0.06] pt-3">
						<div class="mb-2 flex items-center justify-between text-[13px]">
							<span class="text-[#d1d1d6]">Risiko per trade</span>
							<span class="font-semibold text-[#ffd60a] tabular-nums">
								{riskPercent}% (${riskAmountUsd.toFixed(2)})
							</span>
						</div>
						<div class="grid grid-cols-4 gap-1.5 rounded-xl bg-[#1c1c1e] p-1">
							{#each [0.5, 1.0, 2.0, 3.0] as r (r)}
								<button
									type="button"
									onclick={() => handleRiskChange(r)}
									class="rounded-lg py-1.5 text-[12px] font-semibold tabular-nums transition-colors {riskPercent ===
									r
										? 'bg-[#0a84ff] text-white'
										: 'text-[#98989d] hover:bg-white/[0.06] hover:text-white'}"
								>
									{r}%
								</button>
							{/each}
						</div>
					</div>
				</div>

				<!-- Active Levels -->
				<div class="divide-y divide-white/[0.06] rounded-2xl bg-[#141416] px-4 text-[13px]">
					<div class="flex items-center justify-between py-2.5">
						<span class="text-[#98989d]">Harga masuk</span>
						<span class="font-medium text-white tabular-nums">${formatPrice(entry)}</span>
					</div>
					<div class="flex items-center justify-between py-2.5">
						<span class="text-[#98989d]">Stop Loss</span>
						<span class="font-medium text-[#ff453a] tabular-nums">
							${formatPrice(stopLoss)} (-{stopDistancePercent.toFixed(2)}%)
						</span>
					</div>
					<div class="flex items-center justify-between py-2.5">
						<span class="text-[#98989d]">Take Profit</span>
						<span class="font-medium text-[#30d158] tabular-nums">
							${formatPrice(takeProfit)} (+{calculatedRr.toFixed(2)}R)
						</span>
					</div>
				</div>

				<!-- Leverage Feedback -->
				<div class="flex items-start gap-2.5 rounded-2xl p-3.5 {leverageStatus.tone}">
					{#if effectiveLeverage <= 3}
						<ShieldCheck class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
					{:else}
						<AlertTriangle class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
					{/if}
					<div class="text-[12px] leading-snug">
						<span class="font-semibold">
							Leverage efektif {effectiveLeverage.toFixed(1)}x ({leverageStatus.label}).
						</span>
						<span class="opacity-85"> {leverageStatus.detail}</span>
					</div>
				</div>
			</div>

			<!-- Footer -->
			<div class="flex items-center justify-between border-t border-white/[0.06] px-5 py-3.5">
				<span class="text-[11px] text-[#8e8e93]">Disarankan maksimal 1% sampai 2% per posisi</span>
				<button
					type="button"
					onclick={() => (isOpen = false)}
					class="rounded-full bg-[#0a84ff] px-4 py-1.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#0071e3]"
				>
					Selesai
				</button>
			</div>
		</div>
	</div>
{/if}
