<script lang="ts">
	import type { Signal } from '$lib/types/signal';
	import type { DerivativesData } from '$lib/types/market';
	import {
		ArrowUpRight,
		ArrowDownRight,
		PauseCircle,
		ShieldAlert,
		Calculator,
		CheckSquare,
		ChevronDown
	} from 'lucide-svelte';
	import { formatPrice } from '$lib/utils';
	import PositionSizeCalculator from '$lib/components/trade/PositionSizeCalculator.svelte';
	import TradeChecklistModal from '$lib/components/trade/TradeChecklistModal.svelte';
	import { marketStore } from '$lib/stores/market.svelte';

	let {
		signal = null,
		derivatives = null,
		currentPrice = 0
	}: {
		signal: Signal | null;
		derivatives: DerivativesData | null;
		currentPrice: number;
	} = $props();

	let isCalculatorOpen = $state(false);
	let isChecklistOpen = $state(false);

	let slPercent = $derived(
		signal && signal.entry > 0 && signal.stopLoss > 0
			? Math.abs(((signal.stopLoss - signal.entry) / signal.entry) * 100).toFixed(2)
			: '0.00'
	);

	let tpPercent = $derived(
		signal && signal.entry > 0 && signal.takeProfit > 0
			? Math.abs(((signal.takeProfit - signal.entry) / signal.entry) * 100).toFixed(2)
			: '0.00'
	);

	let statusMeta = $derived.by(() => {
		const dir = signal?.direction;
		if (dir === 'LONG') {
			return {
				title: 'Peluang Beli (LONG)',
				summary: 'Arah tren, momentum, dan filter risiko sedang mendukung posisi naik.',
				badgeClass: 'bg-[#30d158]/15 text-[#30d158]'
			};
		}
		if (dir === 'SHORT') {
			return {
				title: 'Peluang Jual (SHORT)',
				summary: 'Arah tren, momentum, dan filter risiko sedang mendukung posisi turun.',
				badgeClass: 'bg-[#ff453a]/15 text-[#ff453a]'
			};
		}
		if (dir === 'WAIT') {
			return {
				title: 'Tunggu Konfirmasi',
				summary:
					signal?.risks?.[0] ??
					'Belum ada titik masuk yang rapi. Tunggu candle baru atau pullback.',
				badgeClass: 'bg-[#ffd60a]/15 text-[#ffd60a]'
			};
		}
		return {
			title: 'Jangan Masuk Dulu',
			summary:
				signal?.risks?.[0] ?? 'Kondisi pasar belum memenuhi filter risiko untuk membuka posisi.',
			badgeClass: 'bg-white/[0.08] text-[#d1d1d6]'
		};
	});

	let scoreColor = $derived(
		signal && signal.score >= 70
			? 'text-[#30d158]'
			: signal && signal.score >= 50
				? 'text-[#ffd60a]'
				: 'text-[#98989d]'
	);

	let scoreBarColor = $derived(
		signal && signal.score >= 70
			? 'bg-[#30d158]'
			: signal && signal.score >= 50
				? 'bg-[#ffd60a]'
				: 'bg-[#636366]'
	);

	let breakdownRows = $derived(
		signal?.scoreBreakdown
			? [
					{ label: 'Tren EMA (20%)', value: signal.scoreBreakdown.trend },
					{ label: 'Struktur & ICT (20%)', value: signal.scoreBreakdown.structure },
					{ label: 'Momentum RSI (15%)', value: signal.scoreBreakdown.momentum },
					{ label: 'Volume & sesi (15%)', value: signal.scoreBreakdown.volume },
					{ label: 'Derivatif & OI (10%)', value: signal.scoreBreakdown.derivatives },
					{ label: 'Volatilitas (10%)', value: signal.scoreBreakdown.volatility },
					{ label: 'Timeframe besar (10%)', value: signal.scoreBreakdown.consensus }
				]
			: []
	);
</script>

<section
	class="flex flex-col gap-5 rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-5 sm:p-6"
>
	<!-- Primary Answer: Status + Score -->
	<div class="flex flex-wrap items-start justify-between gap-4">
		<div class="flex min-w-0 flex-1 flex-col gap-2">
			<div class="flex flex-wrap items-center gap-2">
				<span
					class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold {statusMeta.badgeClass}"
				>
					{#if signal?.direction === 'LONG'}
						<ArrowUpRight class="h-3.5 w-3.5" aria-hidden="true" />
					{:else if signal?.direction === 'SHORT'}
						<ArrowDownRight class="h-3.5 w-3.5" aria-hidden="true" />
					{:else if signal?.direction === 'WAIT'}
						<PauseCircle class="h-3.5 w-3.5" aria-hidden="true" />
					{:else}
						<ShieldAlert class="h-3.5 w-3.5" aria-hidden="true" />
					{/if}
					{statusMeta.title}
				</span>
				<span class="text-[12px] text-[#8e8e93]">
					{signal?.timeframe?.toUpperCase() ?? marketStore.timeframe.toUpperCase()} · {signal?.strategy ??
						'Menganalisis'}
				</span>
			</div>

			<p class="max-w-xl text-[14px] leading-relaxed text-[#d1d1d6]">
				{statusMeta.summary}
			</p>
		</div>

		<div class="flex shrink-0 flex-col items-end">
			<span class="text-[11px] font-medium text-[#8e8e93]">Skor kualitas</span>
			<div class="flex items-baseline gap-0.5 tabular-nums">
				<span class="text-[34px] leading-none font-bold tracking-tight {scoreColor}">
					{signal?.score ?? 0}
				</span>
				<span class="text-[13px] font-medium text-[#8e8e93]">/100</span>
			</div>
			<div class="mt-2 h-1.5 w-24 overflow-hidden rounded-full bg-[#2c2c2e]">
				<div
					class="h-full rounded-full transition-all duration-300 {scoreBarColor}"
					style="width: {Math.min(100, Math.max(0, signal?.score ?? 0))}%"
				></div>
			</div>
		</div>
	</div>

	<!-- Key Metrics (Calm 3-column summary) -->
	<div class="grid grid-cols-3 divide-x divide-white/[0.06] rounded-2xl bg-[#141416] py-3">
		<div class="px-3 text-center">
			<div class="text-[11px] text-[#8e8e93]">Peluang (est.)</div>
			<div class="mt-0.5 text-[16px] font-semibold text-white tabular-nums">
				{signal?.probability ?? 0}%
			</div>
		</div>
		<div class="px-3 text-center">
			<div class="text-[11px] text-[#8e8e93]">Nilai harapan</div>
			<div
				class="mt-0.5 text-[16px] font-semibold tabular-nums {signal && signal.expectancy > 0
					? 'text-[#30d158]'
					: signal && signal.expectancy < 0
						? 'text-[#ff453a]'
						: 'text-[#d1d1d6]'}"
			>
				{signal && signal.expectancy > 0 ? `+${signal.expectancy}R` : `${signal?.expectancy ?? 0}R`}
			</div>
		</div>
		<div class="px-3 text-center">
			<div class="text-[11px] text-[#8e8e93]">Risk : Reward</div>
			<div class="mt-0.5 text-[16px] font-semibold text-white tabular-nums">
				{signal && signal.riskReward > 0 ? `1 : ${signal.riskReward}` : '-'}
			</div>
		</div>
	</div>

	<!-- Trade Plan (only when active LONG or SHORT) -->
	{#if signal && (signal.direction === 'LONG' || signal.direction === 'SHORT')}
		<div class="divide-y divide-white/[0.06] rounded-2xl bg-[#141416] px-4">
			<div class="flex items-center justify-between py-3 text-[14px]">
				<span class="text-[#98989d]">Harga masuk (Entry)</span>
				<span class="font-semibold text-[#64d2ff] tabular-nums">
					${formatPrice(signal.entry)}
				</span>
			</div>
			<div class="flex items-center justify-between py-3 text-[14px]">
				<span class="text-[#98989d]">Batas rugi (Stop Loss)</span>
				<span class="font-semibold text-[#ff453a] tabular-nums">
					${formatPrice(signal.stopLoss)}
					<span class="ml-1 text-[12px] font-normal text-[#ff453a]/80">(-{slPercent}%)</span>
				</span>
			</div>
			<div class="flex items-center justify-between py-3 text-[14px]">
				<span class="text-[#98989d]">Target untung (Take Profit)</span>
				<span class="font-semibold text-[#30d158] tabular-nums">
					${formatPrice(signal.takeProfit)}
					<span class="ml-1 text-[12px] font-normal text-[#30d158]/80">(+{tpPercent}%)</span>
				</span>
			</div>
		</div>
	{/if}

	<!-- Primary Actions -->
	<div class="flex flex-wrap items-center gap-2.5">
		<button
			type="button"
			onclick={() => (isCalculatorOpen = true)}
			class="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#0a84ff] px-4 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#0071e3] focus-visible:ring-2 focus-visible:ring-[#0a84ff] focus-visible:outline-none sm:flex-none"
		>
			<Calculator class="h-4 w-4" aria-hidden="true" />
			<span>Hitung ukuran posisi</span>
		</button>

		<button
			type="button"
			onclick={() => (isChecklistOpen = true)}
			class="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#2c2c2e] px-4 py-2.5 text-[13px] font-medium text-[#f5f5f7] transition-colors hover:bg-[#3a3a3c] focus-visible:ring-2 focus-visible:ring-[#0a84ff] focus-visible:outline-none sm:flex-none"
		>
			<CheckSquare class="h-4 w-4 text-[#30d158]" aria-hidden="true" />
			<span>Checklist sebelum masuk</span>
		</button>
	</div>

	<!-- Progressive Disclosure: Score Breakdown -->
	{#if breakdownRows.length > 0}
		<details class="group rounded-2xl bg-[#141416] px-4 py-2.5">
			<summary
				class="flex list-none items-center justify-between text-[13px] font-medium text-[#d1d1d6] select-none"
			>
				<span>Lihat rincian skor</span>
				<ChevronDown
					class="h-4 w-4 text-[#8e8e93] transition-transform duration-150 group-open:rotate-180"
					aria-hidden="true"
				/>
			</summary>
			<div class="mt-3 flex flex-col gap-2.5 border-t border-white/[0.06] pt-3">
				{#each breakdownRows as row (row.label)}
					<div class="flex flex-col gap-1">
						<div class="flex items-center justify-between text-[12px]">
							<span class="text-[#98989d]">{row.label}</span>
							<span class="font-medium text-[#f5f5f7] tabular-nums">{row.value}/100</span>
						</div>
						<div class="h-1.5 w-full overflow-hidden rounded-full bg-[#2c2c2e]">
							<div
								class="h-full rounded-full {row.value >= 70
									? 'bg-[#30d158]'
									: row.value >= 50
										? 'bg-[#ffd60a]'
										: 'bg-[#ff453a]'}"
								style="width: {Math.min(100, Math.max(0, row.value))}%"
							></div>
						</div>
					</div>
				{/each}
			</div>
		</details>
	{/if}
</section>

<PositionSizeCalculator
	bind:isOpen={isCalculatorOpen}
	symbol={signal?.symbol || marketStore.symbol}
	direction={signal?.direction || 'LONG'}
	entry={signal?.entry || currentPrice}
	stopLoss={signal?.stopLoss || (currentPrice > 0 ? currentPrice * 0.98 : 0)}
	takeProfit={signal?.takeProfit || (currentPrice > 0 ? currentPrice * 1.04 : 0)}
/>

<TradeChecklistModal
	bind:isOpen={isChecklistOpen}
	{signal}
	{derivatives}
	mtfAnalysis={marketStore.mtfAnalysis}
/>
