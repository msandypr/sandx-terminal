<script lang="ts">
	import { resolve } from '$app/paths';
	import { marketStore } from '$lib/stores/market.svelte';
	import { EXCHANGE_META } from '$lib/types/market';
	import SignalCard from '$lib/components/signal/SignalCard.svelte';
	import MultiTimeframeConsensus from '$lib/components/signal/MultiTimeframeConsensus.svelte';
	import InstitutionalAlphaCard from '$lib/components/signal/InstitutionalAlphaCard.svelte';
	import SignalReasons from '$lib/components/signal/SignalReasons.svelte';
	import { Card, CardContent } from '$lib/components/ui/card';
	import { Activity, CandlestickChart } from 'lucide-svelte';
	import { formatPrice } from '$lib/utils';
</script>

<svelte:head>
	<title>Signal — SANDX Terminal</title>
</svelte:head>

<div class="mx-auto flex max-w-[1920px] flex-col gap-3 pb-8 sm:gap-4">
	<!-- Signal Context Bar -->
	<div
		class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800/80 bg-zinc-900/50 px-4 py-2.5 text-xs"
	>
		<div class="flex flex-wrap items-center gap-2 font-mono">
			<Activity class="h-4 w-4 text-emerald-400" />
			<span class="font-bold text-zinc-100">QUANT SIGNAL ENGINE</span>
			<span class="rounded bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-200">
				{marketStore.symbol}
			</span>
			<span class="rounded bg-zinc-800/80 px-2 py-0.5 text-[10px] text-amber-300">
				{EXCHANGE_META[marketStore.exchange].label}
			</span>
			<span class="rounded bg-zinc-800/80 px-2 py-0.5 text-[10px] text-zinc-300">
				{marketStore.timeframe.toUpperCase()}
			</span>
		</div>

		<a
			href={resolve('/')}
			class="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 font-mono text-[11px] font-medium text-zinc-200 transition-colors hover:bg-zinc-800"
		>
			<CandlestickChart class="h-3.5 w-3.5 text-emerald-400" />
			<span>Buka di Chart Pro</span>
		</a>
	</div>

	<div class="grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-12">
		<!-- Left Column: Signal Card + Institutional Alpha -->
		<div class="flex flex-col gap-3 sm:gap-4 lg:col-span-5 xl:col-span-4">
			<SignalCard
				signal={marketStore.signal}
				derivatives={marketStore.derivatives}
				currentPrice={marketStore.currentPrice}
			/>

			<InstitutionalAlphaCard institutional={marketStore.signal?.institutional} />
		</div>

		<!-- Right Column: MTF Consensus, Indicators, Reasons & Derivatives -->
		<div class="flex flex-col gap-3 sm:gap-4 lg:col-span-7 xl:col-span-8">
			<MultiTimeframeConsensus
				mtfAnalysis={marketStore.mtfAnalysis}
				activeTimeframe={marketStore.timeframe}
				onSelectTimeframe={(tf) => marketStore.setTimeframe(tf)}
			/>

			<Card class="border-zinc-800/80 bg-zinc-900/50">
				<CardContent class="flex flex-col gap-2.5 p-3 text-xs text-zinc-200 sm:p-3.5">
					<div class="flex items-center justify-between border-b border-zinc-800/80 pb-2">
						<div class="flex items-center gap-1.5">
							<Activity class="h-3.5 w-3.5 text-zinc-400" />
							<span class="font-semibold text-zinc-200">KEY MOMENTUM & TECHNICAL INDICATORS</span>
						</div>
						<span class="font-mono text-[10px] text-zinc-500">
							{marketStore.timeframe.toUpperCase()} TIMEFRAME
						</span>
					</div>

					<div
						class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 font-mono text-[11px] text-zinc-300"
					>
						<div class="flex items-center gap-2">
							<span class="text-[9px] font-semibold tracking-wider text-zinc-500 uppercase">
								Moving Averages:
							</span>
							{#if marketStore.indicators?.latest?.ema20 && marketStore.indicators?.latest?.ema50 && marketStore.indicators?.latest?.ema200}
								{@const e20 = marketStore.indicators.latest.ema20}
								{@const e50 = marketStore.indicators.latest.ema50}
								{@const e200 = marketStore.indicators.latest.ema200}
								{@const isBullish = e20 > e50 && e50 > e200}
								{@const isBearish = e20 < e50 && e50 < e200}
								<span
									class="rounded px-1.5 py-0.5 text-[9px] font-semibold {isBullish
										? 'border border-emerald-800/60 bg-emerald-950/80 text-emerald-400'
										: isBearish
											? 'border border-rose-800/60 bg-rose-950/80 text-rose-400'
											: 'border border-zinc-700/60 bg-zinc-800 text-zinc-300'}"
								>
									{isBullish
										? 'BULLISH ALIGNMENT'
										: isBearish
											? 'BEARISH ALIGNMENT'
											: 'MIXED / CONSOLIDATING'}
								</span>
							{/if}
						</div>

						<div class="flex flex-wrap items-center gap-3 text-[10px] sm:gap-4">
							{#if marketStore.indicators?.latest?.ema20}
								<div class="flex items-center gap-1.5">
									<span class="inline-block h-2 w-2 rounded-full bg-sky-400"></span>
									<span class="text-zinc-400">EMA20:</span>
									<span class="font-semibold text-sky-400">
										${formatPrice(marketStore.indicators.latest.ema20)}
									</span>
								</div>
							{/if}
							{#if marketStore.indicators?.latest?.ema50}
								<div class="flex items-center gap-1.5">
									<span class="inline-block h-2 w-2 rounded-full bg-amber-400"></span>
									<span class="text-zinc-400">EMA50:</span>
									<span class="font-semibold text-amber-400">
										${formatPrice(marketStore.indicators.latest.ema50)}
									</span>
								</div>
							{/if}
							{#if marketStore.indicators?.latest?.ema200}
								<div class="flex items-center gap-1.5">
									<span class="inline-block h-2 w-2 rounded-full bg-violet-400"></span>
									<span class="text-zinc-400">EMA200:</span>
									<span class="font-semibold text-violet-400">
										${formatPrice(marketStore.indicators.latest.ema200)}
									</span>
								</div>
							{/if}
						</div>
					</div>

					<div class="grid grid-cols-2 gap-2 pt-0.5 font-mono text-[11px] sm:grid-cols-4">
						<div
							class="flex flex-col gap-1 rounded-lg border border-zinc-800 bg-zinc-950/60 p-2 sm:p-2.5"
						>
							<div class="flex items-center justify-between">
								<span class="text-[10px] tracking-wider text-zinc-500 uppercase">RSI (14)</span>
								<span
									class="font-bold {marketStore.indicators?.latest?.rsi &&
									marketStore.indicators.latest.rsi > 70
										? 'text-rose-400'
										: marketStore.indicators?.latest?.rsi && marketStore.indicators.latest.rsi < 30
											? 'text-emerald-400'
											: 'text-indigo-300'}"
								>
									{marketStore.indicators?.latest?.rsi?.toFixed(1) ?? 'N/A'}
								</span>
							</div>
							<div class="relative mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
								<div class="absolute top-0 right-[30%] bottom-0 left-[30%] bg-zinc-700/50"></div>
								{#if marketStore.indicators?.latest?.rsi}
									<div
										class="h-full rounded-full transition-all duration-300 {marketStore.indicators
											.latest.rsi > 70
											? 'bg-rose-500'
											: marketStore.indicators.latest.rsi < 30
												? 'bg-emerald-500'
												: 'bg-indigo-400'}"
										style="width: {Math.min(100, Math.max(0, marketStore.indicators.latest.rsi))}%"
									></div>
								{/if}
							</div>
							<div class="flex justify-between text-[9px] text-zinc-500">
								<span>30 OS</span>
								<span class="font-semibold text-zinc-400">
									{marketStore.indicators?.latest?.rsi && marketStore.indicators.latest.rsi > 70
										? 'OVERBOUGHT'
										: marketStore.indicators?.latest?.rsi && marketStore.indicators.latest.rsi < 30
											? 'OVERSOLD'
											: 'NEUTRAL'}
								</span>
								<span>70 OB</span>
							</div>
						</div>

						<div
							class="flex flex-col justify-between rounded-lg border border-zinc-800 bg-zinc-950/60 p-2 sm:p-2.5"
						>
							<span class="text-[10px] tracking-wider text-zinc-500 uppercase">ATR (14)</span>
							<div class="font-mono text-sm font-semibold text-zinc-100">
								${formatPrice(marketStore.indicators?.latest?.atr)}
							</div>
							<span class="text-[9px] text-zinc-500">Expected Candle Range</span>
						</div>

						<div
							class="flex flex-col justify-between rounded-lg border border-zinc-800 bg-zinc-950/60 p-2 sm:p-2.5"
						>
							<span class="text-[10px] tracking-wider text-zinc-500 uppercase">MACD Hist</span>
							<div
								class="font-mono text-sm font-semibold {marketStore.indicators?.latest?.macd &&
								marketStore.indicators.latest.macd.histogram >= 0
									? 'text-emerald-400'
									: 'text-rose-400'}"
							>
								{marketStore.indicators?.latest?.macd
									? (marketStore.indicators.latest.macd.histogram >= 0 ? '+' : '') +
										marketStore.indicators.latest.macd.histogram.toFixed(2)
									: 'N/A'}
							</div>
							<span
								class="text-[9px] {marketStore.indicators?.latest?.macd &&
								marketStore.indicators.latest.macd.histogram >= 0
									? 'text-emerald-500/80'
									: 'text-rose-500/80'}"
							>
								{marketStore.indicators?.latest?.macd &&
								marketStore.indicators.latest.macd.histogram >= 0
									? 'Bullish Momentum'
									: 'Bearish Momentum'}
							</span>
						</div>

						<div
							class="flex flex-col justify-between rounded-lg border border-zinc-800 bg-zinc-950/60 p-2 sm:p-2.5"
						>
							<span class="text-[10px] tracking-wider text-zinc-500 uppercase"
								>Relative Vol (RVol)</span
							>
							<div
								class="font-mono text-sm font-semibold {marketStore.indicators?.latest?.rvol &&
								marketStore.indicators.latest.rvol > 1.2
									? 'text-amber-400'
									: 'text-zinc-100'}"
							>
								{marketStore.indicators?.latest?.rvol
									? `${marketStore.indicators.latest.rvol}x`
									: 'N/A'}
							</div>
							<span class="text-[9px] text-zinc-500">vs 20-period SMA</span>
						</div>
					</div>

					<div
						class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 font-mono text-[11px] text-zinc-300"
					>
						<div class="flex flex-wrap items-center gap-2">
							<span class="text-[9px] font-semibold tracking-wider text-zinc-500 uppercase">
								Structure:
							</span>
							<span
								class="font-bold {marketStore.indicators?.structure.bias === 'BULLISH'
									? 'text-emerald-400'
									: marketStore.indicators?.structure.bias === 'BEARISH'
										? 'text-rose-400'
										: 'text-amber-400'}"
							>
								{marketStore.indicators?.structure.structureLabel ?? 'Analyzing'}
							</span>
							{#if marketStore.indicators?.structure.event}
								<span
									class="rounded px-1.5 py-0.5 text-[9px] font-bold tracking-wide {marketStore
										.indicators.structure.event.direction === 'BULLISH'
										? 'border border-emerald-800/90 bg-emerald-950/90 text-emerald-400 shadow-xs'
										: 'border border-rose-800/90 bg-rose-950/90 text-rose-400 shadow-xs'}"
									title={marketStore.indicators.structure.event.description}
								>
									{marketStore.indicators.structure.event.label}
								</span>
							{/if}
						</div>

						<div class="flex items-center gap-3 text-[10px] sm:gap-4">
							{#if marketStore.indicators?.structure.nearestSupport}
								<div class="flex items-center gap-1">
									<span class="text-zinc-500">Support:</span>
									<span class="font-semibold text-emerald-400">
										${formatPrice(marketStore.indicators.structure.nearestSupport)}
									</span>
								</div>
							{/if}
							{#if marketStore.indicators?.structure.nearestResistance}
								<div class="flex items-center gap-1">
									<span class="text-zinc-500">Resistance:</span>
									<span class="font-semibold text-rose-400">
										${formatPrice(marketStore.indicators.structure.nearestResistance)}
									</span>
								</div>
							{/if}
						</div>
					</div>
				</CardContent>
			</Card>

			<SignalReasons signal={marketStore.signal} derivatives={marketStore.derivatives} />
		</div>
	</div>
</div>
