<script lang="ts">
	import { resolve } from '$app/paths';
	import { marketStore } from '$lib/stores/market.svelte';
	import { EXCHANGE_META, isGoldSymbol } from '$lib/types/market';
	import { computeIctBias } from '$lib/analysis/ict';
	import { findOrderBlocks, type OrderBlockZone } from '$lib/indicators';
	import SignalCard from '$lib/components/signal/SignalCard.svelte';
	import MultiTimeframeConsensus from '$lib/components/signal/MultiTimeframeConsensus.svelte';
	import InstitutionalAlphaCard from '$lib/components/signal/InstitutionalAlphaCard.svelte';
	import SignalReasons from '$lib/components/signal/SignalReasons.svelte';
	import { CandlestickChart, ChevronDown } from 'lucide-svelte';
	import { formatPrice } from '$lib/utils';

	type SavedSignal = {
		id: string;
		symbol: string;
		timeframe: string;
		direction: string;
		score: number;
		probability: number;
		expectedValue: number;
		entry: number;
		stopLoss: number;
		takeProfit: number;
		riskReward: number;
		strategy: string;
		createdAt: number;
	};

	let savedSignals = $state<SavedSignal[]>([]);
	let historyLoading = $state(false);

	$effect(() => {
		const sym = marketStore.symbol;
		const controller = new AbortController();
		historyLoading = true;
		fetch(`/api/signals/history?symbol=${encodeURIComponent(sym)}&limit=15`, {
			signal: controller.signal
		})
			.then((res) => res.json())
			.then((json) => {
				if (controller.signal.aborted) return;
				savedSignals = json.success && Array.isArray(json.signals) ? json.signals : [];
			})
			.catch(() => {
				if (!controller.signal.aborted) savedSignals = [];
			})
			.finally(() => {
				if (!controller.signal.aborted) historyLoading = false;
			});

		return () => controller.abort();
	});

	function formatHistoryTime(ts: number): string {
		return new Date(ts).toLocaleDateString('id-ID', {
			day: '2-digit',
			month: 'short',
			hour: '2-digit',
			minute: '2-digit'
		});
	}

	let isGold = $derived(isGoldSymbol(marketStore.symbol));

	let ictBias = $derived.by(() => {
		void marketStore.candlesRevision;
		return computeIctBias(
			marketStore.candles,
			marketStore.indicators?.structure ?? null,
			marketStore.levels
		);
	});

	let rangePercent = $derived.by(() => {
		if (!ictBias) return 50;
		const span = ictBias.rangeHigh - ictBias.rangeLow;
		if (span <= 0) return 50;
		const cur =
			marketStore.currentPrice ||
			(marketStore.candles.length > 0
				? marketStore.candles[marketStore.candles.length - 1].close
				: ictBias.eqLevel);
		return Math.min(100, Math.max(0, Math.round(((cur - ictBias.rangeLow) / span) * 100)));
	});

	let nearestOb = $derived.by<{ bull: OrderBlockZone | null; bear: OrderBlockZone | null }>(() => {
		void marketStore.candlesRevision;
		if (marketStore.candles.length < 8) return { bull: null, bear: null };
		const cur =
			marketStore.currentPrice || marketStore.candles[marketStore.candles.length - 1].close;
		const unmit = findOrderBlocks(marketStore.candles, 120).filter((b) => !b.isMitigated);
		const byDist = (a: { midpoint: number }, b: { midpoint: number }) =>
			Math.abs(cur - a.midpoint) - Math.abs(cur - b.midpoint);
		return {
			bull: unmit.filter((b) => b.type === 'BULLISH').sort(byDist)[0] ?? null,
			bear: unmit.filter((b) => b.type === 'BEARISH').sort(byDist)[0] ?? null
		};
	});

	let rsiValue = $derived(marketStore.indicators?.latest?.rsi ?? null);
	let rvolValue = $derived(marketStore.indicators?.latest?.rvol ?? null);
	let atrValue = $derived(marketStore.indicators?.latest?.atr ?? null);
	let emaStatus = $derived.by(() => {
		const l = marketStore.indicators?.latest;
		if (!l?.ema20 || !l?.ema50 || !l?.ema200) return { label: 'Memuat', color: 'text-[#8e8e93]' };
		if (l.ema20 > l.ema50 && l.ema50 > l.ema200) {
			return { label: 'Selaras naik', color: 'text-[#30d158]' };
		}
		if (l.ema20 < l.ema50 && l.ema50 < l.ema200) {
			return { label: 'Selaras turun', color: 'text-[#ff453a]' };
		}
		return { label: 'Campuran', color: 'text-[#ffd60a]' };
	});
</script>

<svelte:head>
	<title>{isGold ? 'Gold Signal' : 'Crypto Signal'} · SANDX Terminal</title>
</svelte:head>

<div class="mx-auto flex max-w-6xl flex-col gap-4 pb-10">
	<!-- Calm Page Header -->
	<div class="flex flex-wrap items-center justify-between gap-3 px-1 pt-1">
		<div>
			<div class="flex flex-wrap items-center gap-2">
				<h1 class="text-[24px] font-bold tracking-tight text-white">
					{marketStore.symbol}
				</h1>
				<span
					class="rounded-full bg-[#1c1c1e] px-2.5 py-0.5 text-[12px] font-medium text-[#98989d]"
				>
					{EXCHANGE_META[marketStore.exchange].label}
				</span>
				<span
					class="rounded-full bg-[#1c1c1e] px-2.5 py-0.5 text-[12px] font-medium text-[#d1d1d6]"
				>
					{marketStore.timeframe.toUpperCase()}
				</span>
			</div>
			<p class="mt-0.5 text-[13px] text-[#8e8e93]">
				Ringkasan sinyal, arah timeframe, dan level penting dalam satu tampilan.
			</p>
		</div>

		<a
			href={resolve(isGold ? '/gold' : '/chart')}
			class="btn-kumo-secondary inline-flex items-center gap-2 px-4 py-2 text-[13px] font-medium focus-visible:ring-2 focus-visible:ring-[#30d158] focus-visible:outline-none"
		>
			<CandlestickChart class="h-4 w-4 text-[#30d158]" aria-hidden="true" />
			<span>{isGold ? 'Buka Gold Chart' : 'Buka Crypto Chart'}</span>
		</a>
	</div>

	<!-- 1. Hero Decision Card -->
	<SignalCard
		signal={marketStore.signal}
		derivatives={marketStore.derivatives}
		currentPrice={marketStore.currentPrice}
	/>

	<!-- 2. Timeframe Direction -->
	<MultiTimeframeConsensus
		mtfAnalysis={marketStore.mtfAnalysis}
		activeTimeframe={marketStore.timeframe}
		onSelectTimeframe={(tf) => marketStore.setTimeframe(tf)}
	/>

	<!-- 3. ICT Position Meter & Key Chart Levels -->
	<section class="grid grid-cols-1 gap-4 lg:grid-cols-12">
		<div
			class="flex flex-col gap-4 rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-5 lg:col-span-6"
		>
			<div class="flex items-baseline justify-between gap-2">
				<h2 class="text-[15px] font-semibold text-white">Posisi harga (ICT)</h2>
				{#if ictBias}
					<span
						class="text-[12px] font-semibold {ictBias.zone === 'DISCOUNT'
							? 'text-[#30d158]'
							: ictBias.zone === 'PREMIUM'
								? 'text-[#ff453a]'
								: 'text-[#ffd60a]'}"
					>
						{ictBias.zone === 'DISCOUNT'
							? 'Discount (area bawah)'
							: ictBias.zone === 'PREMIUM'
								? 'Premium (area atas)'
								: 'EQ (tengah rentang)'}
					</span>
				{/if}
			</div>

			{#if ictBias}
				<!-- Visual Range Meter -->
				<div class="flex flex-col gap-2">
					<div class="relative h-3 w-full rounded-full bg-[#141416]">
						<div class="absolute inset-y-0 left-1/2 w-px bg-[#ffd60a]/70"></div>
						<div
							class="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#1c1c1e] shadow-sm {ictBias.zone ===
							'DISCOUNT'
								? 'bg-[#30d158]'
								: ictBias.zone === 'PREMIUM'
									? 'bg-[#ff453a]'
									: 'bg-[#ffd60a]'}"
							style="left: {rangePercent}%"
						></div>
					</div>
					<div class="flex items-center justify-between text-[11px] text-[#8e8e93] tabular-nums">
						<span>Low ${formatPrice(ictBias.rangeLow)}</span>
						<span class="font-medium text-[#ffd60a]">EQ ${formatPrice(ictBias.eqLevel)}</span>
						<span>High ${formatPrice(ictBias.rangeHigh)}</span>
					</div>
				</div>

				<div class="divide-y divide-white/[0.06] rounded-2xl bg-[#141416] px-4 text-[13px]">
					<div class="flex items-center justify-between py-2.5">
						<span class="text-[#98989d]">Target likuiditas</span>
						<span class="font-medium text-white">{ictBias.drawOnLiquidity}</span>
					</div>
					<div class="flex items-center justify-between py-2.5">
						<span class="text-[#98989d]">Daily (PDL - PDH)</span>
						<span class="font-medium text-[#5ee580] tabular-nums">
							{marketStore.levels.pdl ? `$${formatPrice(marketStore.levels.pdl)}` : '-'} s/d
							{marketStore.levels.pdh ? `$${formatPrice(marketStore.levels.pdh)}` : '-'}
						</span>
					</div>
					<div class="flex items-center justify-between py-2.5">
						<span class="text-[#98989d]">Weekly (PWL - PWH)</span>
						<span class="font-medium text-[#bf5af2] tabular-nums">
							{marketStore.levels.pwl ? `$${formatPrice(marketStore.levels.pwl)}` : '-'} s/d
							{marketStore.levels.pwh ? `$${formatPrice(marketStore.levels.pwh)}` : '-'}
						</span>
					</div>
					<div class="flex items-center justify-between py-2.5">
						<span class="text-[#98989d]">Order Block terdekat</span>
						<span class="font-medium text-[#d1d1d6] tabular-nums">
							{#if nearestOb.bull}
								OB+ ${formatPrice(nearestOb.bull.midpoint)}
							{:else if nearestOb.bear}
								OB- ${formatPrice(nearestOb.bear.midpoint)}
							{:else}
								Tidak ada
							{/if}
						</span>
					</div>
				</div>
			{:else}
				<p class="rounded-2xl bg-[#141416] px-4 py-6 text-center text-[13px] text-[#8e8e93]">
					Menghitung rentang harga 60 candle terakhir...
				</p>
			{/if}
		</div>

		<!-- Order Flow & Liquidity Card -->
		<div class="lg:col-span-6">
			<InstitutionalAlphaCard institutional={marketStore.signal?.institutional} />
		</div>
	</section>

	<!-- 4. Reasons, Risks & Market Context -->
	<SignalReasons signal={marketStore.signal} derivatives={marketStore.derivatives} />

	<!-- 5. Key Technical Numbers (Clean 4-tile summary) -->
	<section class="flex flex-col gap-3 rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-5">
		<div class="flex flex-wrap items-baseline justify-between gap-2">
			<h2 class="text-[15px] font-semibold text-white">Ringkasan indikator</h2>
			<span class="text-[12px] font-medium {emaStatus.color}">EMA: {emaStatus.label}</span>
		</div>

		<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
			<div class="rounded-2xl bg-[#141416] p-3.5">
				<div class="text-[12px] text-[#8e8e93]">RSI (14)</div>
				<div
					class="mt-1 text-[20px] font-semibold tabular-nums {rsiValue && rsiValue > 70
						? 'text-[#ff453a]'
						: rsiValue && rsiValue < 30
							? 'text-[#30d158]'
							: 'text-white'}"
				>
					{rsiValue !== null ? rsiValue.toFixed(1) : '-'}
				</div>
				<div class="mt-0.5 text-[11px] text-[#8e8e93]">
					{rsiValue && rsiValue > 70
						? 'Jenuh beli'
						: rsiValue && rsiValue < 30
							? 'Jenuh jual'
							: 'Normal'}
				</div>
			</div>

			<div class="rounded-2xl bg-[#141416] p-3.5">
				<div class="text-[12px] text-[#8e8e93]">Volume relatif</div>
				<div
					class="mt-1 text-[20px] font-semibold tabular-nums {rvolValue && rvolValue >= 1.2
						? 'text-[#ffd60a]'
						: 'text-white'}"
				>
					{rvolValue !== null ? `${rvolValue}x` : '-'}
				</div>
				<div class="mt-0.5 text-[11px] text-[#8e8e93]">
					{rvolValue && rvolValue >= 1.2
						? 'Di atas rata-rata'
						: rvolValue && rvolValue < 0.7
							? 'Sepi'
							: 'Rata-rata'}
				</div>
			</div>

			<div class="rounded-2xl bg-[#141416] p-3.5">
				<div class="text-[12px] text-[#8e8e93]">ATR (14)</div>
				<div class="mt-1 text-[20px] font-semibold text-white tabular-nums">
					{atrValue !== null ? `$${formatPrice(atrValue)}` : '-'}
				</div>
				<div class="mt-0.5 text-[11px] text-[#8e8e93]">Gerak rata-rata</div>
			</div>

			<div class="rounded-2xl bg-[#141416] p-3.5">
				<div class="text-[12px] text-[#8e8e93]">Struktur</div>
				<div
					class="mt-1 text-[16px] font-semibold {marketStore.indicators?.structure.bias ===
					'BULLISH'
						? 'text-[#30d158]'
						: marketStore.indicators?.structure.bias === 'BEARISH'
							? 'text-[#ff453a]'
							: 'text-[#ffd60a]'}"
				>
					{marketStore.indicators?.structure.bias === 'BULLISH'
						? 'Naik'
						: marketStore.indicators?.structure.bias === 'BEARISH'
							? 'Turun'
							: 'Datar'}
				</div>
				<div class="mt-0.5 text-[11px] text-[#8e8e93]">
					{marketStore.indicators?.structure.event?.label ?? 'Belum ada BOS/CHoCH'}
				</div>
			</div>
		</div>
	</section>

	<!-- 6. Collapsible Saved Signal History -->
	<details class="group rounded-[20px] border border-white/[0.06] bg-[#1c1c1e]">
		<summary
			class="flex cursor-pointer list-none items-center justify-between gap-2 px-5 py-4 text-[15px] font-semibold text-white [&::-webkit-details-marker]:hidden"
		>
			<div class="flex items-center gap-2">
				<span>Riwayat sinyal tersimpan</span>
				<span
					class="rounded-full bg-[#141416] px-2 py-0.5 text-[11px] font-medium text-[#8e8e93] tabular-nums"
				>
					{savedSignals.length}
				</span>
			</div>
			<ChevronDown
				class="h-4 w-4 text-[#8e8e93] transition-transform group-open:rotate-180"
				aria-hidden="true"
			/>
		</summary>

		<div class="border-t border-white/[0.06] px-5 py-4">
			{#if historyLoading}
				<p class="py-4 text-center text-[13px] text-[#8e8e93]">Memuat riwayat sinyal...</p>
			{:else if savedSignals.length === 0}
				<p class="py-4 text-center text-[13px] text-[#8e8e93]">
					Belum ada sinyal Long atau Short yang tercatat untuk {marketStore.symbol}.
				</p>
			{:else}
				<div class="overflow-x-auto">
					<table class="w-full text-left text-[12px] text-[#f5f5f7]">
						<thead class="text-[11px] text-[#8e8e93]">
							<tr class="border-b border-white/[0.06]">
								<th class="pr-3 pb-2 font-medium">Waktu</th>
								<th class="px-3 pb-2 font-medium">TF</th>
								<th class="px-3 pb-2 font-medium">Arah</th>
								<th class="px-3 pb-2 font-medium">Skor</th>
								<th class="px-3 pb-2 font-medium">Entry</th>
								<th class="px-3 pb-2 font-medium">SL</th>
								<th class="px-3 pb-2 font-medium">TP</th>
								<th class="pb-2 pl-3 font-medium">Strategi</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-white/[0.05] tabular-nums">
							{#each savedSignals as row (row.id)}
								<tr>
									<td class="py-2.5 pr-3 whitespace-nowrap text-[#d1d1d6]">
										{formatHistoryTime(row.createdAt)}
									</td>
									<td class="px-3 py-2.5 text-[#98989d]">{row.timeframe.toUpperCase()}</td>
									<td class="px-3 py-2.5">
										<span
											class="rounded-full px-2 py-0.5 text-[11px] font-semibold {row.direction ===
											'LONG'
												? 'bg-[#30d158]/15 text-[#30d158]'
												: 'bg-[#ff453a]/15 text-[#ff453a]'}"
										>
											{row.direction === 'LONG' ? 'Long' : 'Short'}
										</span>
									</td>
									<td class="px-3 py-2.5 font-medium text-white">{row.score}</td>
									<td class="px-3 py-2.5 text-[#d1d1d6]">${formatPrice(row.entry)}</td>
									<td class="px-3 py-2.5 text-[#ff453a]">${formatPrice(row.stopLoss)}</td>
									<td class="px-3 py-2.5 text-[#30d158]">${formatPrice(row.takeProfit)}</td>
									<td class="max-w-[200px] truncate py-2.5 pl-3 text-[#8e8e93]">{row.strategy}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
		</div>
	</details>
</div>
