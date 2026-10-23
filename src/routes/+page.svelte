<script lang="ts">
	import { marketStore } from '$lib/stores/market.svelte';
	import PriceChart from '$lib/components/charts/PriceChart.svelte';
	import SignalCard from '$lib/components/signal/SignalCard.svelte';
	import MultiTimeframeConsensus from '$lib/components/signal/MultiTimeframeConsensus.svelte';
	import InstitutionalAlphaCard from '$lib/components/signal/InstitutionalAlphaCard.svelte';
	import SignalReasons from '$lib/components/signal/SignalReasons.svelte';
	import { Activity } from 'lucide-svelte';
	import { Card, CardContent } from '$lib/components/ui/card';
	import { formatPrice } from '$lib/utils';
</script>

<div class="flex flex-col gap-3 sm:gap-4 max-w-[1920px] mx-auto">
	<!-- Main Grid Layout -->
	<div class="grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-12">
		<!-- Left / Center: Candlestick Chart & Deep Details (8 cols on xl, 7 on lg) -->
		<div class="flex flex-col gap-3 sm:gap-4 lg:col-span-7 xl:col-span-8 order-1">
			<!-- Chart Container -->
			<div class="w-full">
				<PriceChart
					candles={marketStore.candles}
					indicators={marketStore.indicators}
					signal={marketStore.signal}
					latestTick={marketStore.latestCandleTick}
				/>
			</div>

			<!-- Live Technical Indicators & Momentum Bar (Prominent directly beneath Chart) -->
			<Card class="border-zinc-800/80 bg-zinc-900/50">
				<CardContent class="flex flex-col gap-2.5 p-3 sm:p-3.5 text-xs text-zinc-200">
					<div class="flex items-center justify-between border-b border-zinc-800/80 pb-2">
						<div class="flex items-center gap-1.5">
							<Activity class="h-3.5 w-3.5 text-zinc-400" />
							<span class="font-semibold text-zinc-200">KEY MOMENTUM & TECHNICAL INDICATORS</span>
						</div>
						<span class="text-[10px] text-zinc-500 font-mono">{marketStore.timeframe.toUpperCase()} TIMEFRAME</span>
					</div>

					<!-- Moving Averages (EMA 20 / 50 / 200) Strip -->
					<div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-[11px] font-mono text-zinc-300">
						<div class="flex items-center gap-2">
							<span class="text-zinc-500 uppercase text-[9px] tracking-wider font-semibold">Moving Averages:</span>
							{#if marketStore.indicators?.latest?.ema20 && marketStore.indicators?.latest?.ema50 && marketStore.indicators?.latest?.ema200}
								{@const e20 = marketStore.indicators.latest.ema20}
								{@const e50 = marketStore.indicators.latest.ema50}
								{@const e200 = marketStore.indicators.latest.ema200}
								{@const isBullish = e20 > e50 && e50 > e200}
								{@const isBearish = e20 < e50 && e50 < e200}
								<span class="rounded px-1.5 py-0.5 text-[9px] font-semibold {isBullish ? 'bg-emerald-950/80 text-emerald-400 border border-emerald-800/60' : isBearish ? 'bg-rose-950/80 text-rose-400 border border-rose-800/60' : 'bg-zinc-800 text-zinc-300 border border-zinc-700/60'}">
									{isBullish ? 'BULLISH ALIGNMENT' : isBearish ? 'BEARISH ALIGNMENT' : 'MIXED / CONSOLIDATING'}
								</span>
							{/if}
						</div>

						<div class="flex flex-wrap items-center gap-3 sm:gap-4 text-[10px]">
							{#if marketStore.indicators?.latest?.ema20}
								<div class="flex items-center gap-1.5">
									<span class="inline-block h-2 w-2 rounded-full bg-sky-400"></span>
									<span class="text-zinc-400">EMA20:</span>
									<span class="text-sky-400 font-semibold">${formatPrice(marketStore.indicators.latest.ema20)}</span>
								</div>
							{/if}
							{#if marketStore.indicators?.latest?.ema50}
								<div class="flex items-center gap-1.5">
									<span class="inline-block h-2 w-2 rounded-full bg-violet-400"></span>
									<span class="text-zinc-400">EMA50:</span>
									<span class="text-violet-400 font-semibold">${formatPrice(marketStore.indicators.latest.ema50)}</span>
								</div>
							{/if}
							{#if marketStore.indicators?.latest?.ema200}
								<div class="flex items-center gap-1.5">
									<span class="inline-block h-2 w-2 rounded-full bg-amber-400"></span>
									<span class="text-zinc-400">EMA200:</span>
									<span class="text-amber-400 font-semibold">${formatPrice(marketStore.indicators.latest.ema200)}</span>
								</div>
							{/if}
						</div>
					</div>

					<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono pt-0.5">
						<!-- 1. RSI with Visual Gauge -->
						<div class="flex flex-col gap-1 rounded-lg border border-zinc-800 bg-zinc-950/60 p-2 sm:p-2.5">
							<div class="flex items-center justify-between">
								<span class="text-[10px] text-zinc-500 uppercase tracking-wider">RSI (14)</span>
								<span class="font-bold {marketStore.indicators?.latest?.rsi && marketStore.indicators.latest.rsi > 70 ? 'text-rose-400' : marketStore.indicators?.latest?.rsi && marketStore.indicators.latest.rsi < 30 ? 'text-emerald-400' : 'text-indigo-300'}">
									{marketStore.indicators?.latest?.rsi?.toFixed(1) ?? 'N/A'}
								</span>
							</div>
							<div class="relative h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden mt-0.5">
								<div class="absolute left-[30%] right-[30%] top-0 bottom-0 bg-zinc-700/50"></div>
								{#if marketStore.indicators?.latest?.rsi}
									<div
										class="h-full rounded-full transition-all duration-300 {marketStore.indicators.latest.rsi > 70 ? 'bg-rose-500' : marketStore.indicators.latest.rsi < 30 ? 'bg-emerald-500' : 'bg-indigo-400'}"
										style="width: {Math.min(100, Math.max(0, marketStore.indicators.latest.rsi))}%"
									></div>
								{/if}
							</div>
							<div class="flex justify-between text-[9px] text-zinc-500">
								<span>30 OS</span>
								<span class="{marketStore.indicators?.latest?.rsi && marketStore.indicators.latest.rsi > 70 ? 'text-rose-400' : marketStore.indicators?.latest?.rsi && marketStore.indicators.latest.rsi < 30 ? 'text-emerald-400' : 'text-zinc-400'} font-semibold">
									{marketStore.indicators?.latest?.rsi && marketStore.indicators.latest.rsi > 70 ? 'OVERBOUGHT' : marketStore.indicators?.latest?.rsi && marketStore.indicators.latest.rsi < 30 ? 'OVERSOLD' : 'NEUTRAL'}
								</span>
								<span>70 OB</span>
							</div>
						</div>

						<!-- 2. ATR (Volatility) -->
						<div class="flex flex-col justify-between rounded-lg border border-zinc-800 bg-zinc-950/60 p-2 sm:p-2.5">
							<span class="text-[10px] text-zinc-500 uppercase tracking-wider">ATR (14)</span>
							<div class="text-sm font-semibold text-zinc-100 font-mono">
								${formatPrice(marketStore.indicators?.latest?.atr)}
							</div>
							<span class="text-[9px] text-zinc-500">Expected Candle Range</span>
						</div>

						<!-- 3. MACD Histogram -->
						<div class="flex flex-col justify-between rounded-lg border border-zinc-800 bg-zinc-950/60 p-2 sm:p-2.5">
							<span class="text-[10px] text-zinc-500 uppercase tracking-wider">MACD Hist</span>
							<div class="text-sm font-semibold font-mono {marketStore.indicators?.latest?.macd && marketStore.indicators.latest.macd.histogram >= 0 ? 'text-emerald-400' : 'text-rose-400'}">
								{marketStore.indicators?.latest?.macd ? (marketStore.indicators.latest.macd.histogram >= 0 ? '+' : '') + marketStore.indicators.latest.macd.histogram.toFixed(2) : 'N/A'}
							</div>
							<span class="text-[9px] {marketStore.indicators?.latest?.macd && marketStore.indicators.latest.macd.histogram >= 0 ? 'text-emerald-500/80' : 'text-rose-500/80'}">
								{marketStore.indicators?.latest?.macd && marketStore.indicators.latest.macd.histogram >= 0 ? 'Bullish Momentum' : 'Bearish Momentum'}
							</span>
						</div>

						<!-- 4. Relative Volume -->
						<div class="flex flex-col justify-between rounded-lg border border-zinc-800 bg-zinc-950/60 p-2 sm:p-2.5">
							<span class="text-[10px] text-zinc-500 uppercase tracking-wider">Relative Vol (RVol)</span>
							<div class="text-sm font-semibold font-mono {marketStore.indicators?.latest?.rvol && marketStore.indicators.latest.rvol > 1.2 ? 'text-amber-400' : 'text-zinc-100'}">
								{marketStore.indicators?.latest?.rvol ? `${marketStore.indicators.latest.rvol}x` : 'N/A'}
							</div>
							<span class="text-[9px] text-zinc-500">vs 20-period SMA</span>
						</div>
					</div>

					<!-- Structure Bias & Key S/R Levels Strip -->
					<div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-[11px] font-mono text-zinc-300">
						<div class="flex flex-wrap items-center gap-2">
							<span class="text-zinc-500 uppercase text-[9px] tracking-wider font-semibold">Structure:</span>
							<span class="font-bold {marketStore.indicators?.structure.bias === 'BULLISH' ? 'text-emerald-400' : marketStore.indicators?.structure.bias === 'BEARISH' ? 'text-rose-400' : 'text-amber-400'}">
								{marketStore.indicators?.structure.structureLabel ?? 'Analyzing'}
							</span>
							{#if marketStore.indicators?.structure.event}
								<span
									class="rounded px-1.5 py-0.5 text-[9px] font-bold tracking-wide {marketStore.indicators.structure.event.direction === 'BULLISH' ? 'bg-emerald-950/90 text-emerald-400 border border-emerald-800/90 shadow-xs' : 'bg-rose-950/90 text-rose-400 border border-rose-800/90 shadow-xs'}"
									title={marketStore.indicators.structure.event.description}
								>
									{marketStore.indicators.structure.event.label}
								</span>
							{/if}
						</div>

						<div class="flex items-center gap-3 sm:gap-4 text-[10px]">
							{#if marketStore.indicators?.structure.nearestSupport}
								<div class="flex items-center gap-1">
									<span class="text-zinc-500">Support:</span>
									<span class="text-emerald-400 font-semibold">${formatPrice(marketStore.indicators.structure.nearestSupport)}</span>
								</div>
							{/if}
							{#if marketStore.indicators?.structure.nearestResistance}
								<div class="flex items-center gap-1">
									<span class="text-zinc-500">Resistance:</span>
									<span class="text-rose-400 font-semibold">${formatPrice(marketStore.indicators.structure.nearestResistance)}</span>
								</div>
							{/if}
						</div>
					</div>
				</CardContent>
			</Card>

			<!-- Reasons, Risks & Derivatives Card (Desktop position) -->
			<div class="hidden lg:block">
				<SignalReasons
					signal={marketStore.signal}
					derivatives={marketStore.derivatives}
				/>
			</div>
		</div>

		<!-- Right Column: Signal Card, Institutional Alpha, MTF Consensus (4 cols on xl, 5 on lg) -->
		<div class="flex flex-col gap-3 sm:gap-4 lg:col-span-5 xl:col-span-4 order-2">
			<!-- Signal Card (Direction, Score, EV, Levels) -->
			<SignalCard
				signal={marketStore.signal}
				derivatives={marketStore.derivatives}
				currentPrice={marketStore.currentPrice}
			/>

			<!-- Institutional Alpha & Order Flow (Smart Money Confluence) -->
			<InstitutionalAlphaCard institutional={marketStore.signal?.institutional} />

			<!-- Multi-Timeframe Consensus Matrix -->
			<MultiTimeframeConsensus
				mtfAnalysis={marketStore.mtfAnalysis}
				activeTimeframe={marketStore.timeframe}
				onSelectTimeframe={(tf) => marketStore.setTimeframe(tf)}
			/>

			<!-- Reasons & Risks (Mobile/Tablet position: stacked after consensus) -->
			<div class="block lg:hidden">
				<SignalReasons
					signal={marketStore.signal}
					derivatives={marketStore.derivatives}
				/>
			</div>
		</div>
	</div>
</div>
