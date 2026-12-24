<script lang="ts">
	import type { Signal } from '$lib/types/signal';
	import type { DerivativesData } from '$lib/types/market';
	import {
		ArrowUpRight,
		ArrowDownRight,
		PauseCircle,
		ShieldAlert,
		Target,
		Crosshair,
		Calculator,
		CheckSquare
	} from 'lucide-svelte';
	import { Card, CardContent } from '$lib/components/ui/card';
	import { Badge } from '$lib/components/ui/badge';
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
</script>

<Card class="border-zinc-800/80 bg-zinc-900/50">
	<CardContent class="flex flex-col gap-3.5 p-3.5 text-zinc-200 sm:p-4">
		<!-- Signal Header Badge & Strategy -->
		<div class="flex items-start justify-between">
			<div>
				<div class="flex flex-wrap items-center gap-2">
					{#if signal?.direction === 'LONG'}
						<Badge variant="emerald" class="px-2.5 py-1 text-xs font-semibold tracking-wide">
							<ArrowUpRight class="h-3.5 w-3.5" /> LONG
						</Badge>
					{:else if signal?.direction === 'SHORT'}
						<Badge variant="rose" class="px-2.5 py-1 text-xs font-semibold tracking-wide">
							<ArrowDownRight class="h-3.5 w-3.5" /> SHORT
						</Badge>
					{:else if signal?.direction === 'WAIT'}
						<Badge variant="amber" class="px-2.5 py-1 text-xs font-semibold tracking-wide">
							<PauseCircle class="h-3.5 w-3.5" /> WAIT
						</Badge>
					{:else}
						<Badge
							variant="secondary"
							class="px-2.5 py-1 text-xs font-semibold tracking-wide text-zinc-400"
						>
							<ShieldAlert class="h-3.5 w-3.5" /> NO TRADE
						</Badge>
					{/if}
					<span class="font-mono text-xs text-zinc-400"
						>TF: <b class="text-zinc-200">{signal?.timeframe?.toUpperCase() ?? '1H'}</b></span
					>
				</div>
				<p class="mt-1.5 line-clamp-1 text-xs text-zinc-400">
					{signal?.strategy ?? 'Searching setup...'}
				</p>
			</div>

			<div class="text-right">
				<div class="text-[10px] font-medium tracking-wider text-zinc-500 uppercase">
					Quality Score
				</div>
				<div
					class="font-mono text-2xl font-bold {signal && signal.score >= 70
						? 'text-emerald-400'
						: signal && signal.score >= 50
							? 'text-amber-400'
							: 'text-zinc-400'}"
				>
					{signal?.score ?? 0}<span class="text-xs font-normal text-zinc-500">/100</span>
				</div>
			</div>
		</div>

		<!-- Probability, EV, and Risk/Reward -->
		<div
			class="grid grid-cols-3 gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5 font-mono text-xs"
		>
			<div>
				<span class="text-[9px] tracking-wider text-zinc-500 uppercase">Win Prob</span>
				<div class="text-xs font-semibold text-zinc-200 sm:text-sm">
					{signal?.probability ?? 0}%
				</div>
			</div>
			<div>
				<span class="text-[9px] tracking-wider text-zinc-500 uppercase">Expected Val</span>
				<div
					class="text-xs font-semibold sm:text-sm {signal && signal.expectancy > 0
						? 'text-emerald-400'
						: signal && signal.expectancy < 0
							? 'text-rose-400'
							: 'text-zinc-400'}"
				>
					{signal && signal.expectancy > 0
						? `+${signal.expectancy}R`
						: `${signal?.expectancy ?? 0}R`}
				</div>
			</div>
			<div>
				<span class="text-[9px] tracking-wider text-zinc-500 uppercase">Risk/Reward</span>
				<div class="text-xs font-semibold text-zinc-200 sm:text-sm">
					1 : {signal?.riskReward ?? 2.0}
				</div>
			</div>
		</div>

		<!-- Execution Levels (Entry, SL, TP) -->
		{#if signal && (signal.direction === 'LONG' || signal.direction === 'SHORT')}
			<div
				class="flex flex-col gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 p-3 font-mono text-xs"
			>
				<div class="flex items-center justify-between">
					<span class="flex items-center gap-1.5 text-zinc-400">
						<Crosshair class="h-3.5 w-3.5 text-sky-400" /> Entry
					</span>
					<span class="font-semibold text-sky-400">${formatPrice(signal.entry)}</span>
				</div>

				<div class="flex items-center justify-between border-t border-zinc-800/80 pt-1.5">
					<span class="flex items-center gap-1.5 text-zinc-400">
						<ShieldAlert class="h-3.5 w-3.5 text-rose-400" /> Stop Loss
					</span>
					<span class="font-semibold text-rose-400">
						${formatPrice(signal.stopLoss)}
						<span class="text-[10px] font-normal text-rose-400/80">(-{slPercent}%)</span>
					</span>
				</div>

				<div class="flex items-center justify-between border-t border-zinc-800/80 pt-1.5">
					<span class="flex items-center gap-1.5 text-zinc-400">
						<Target class="h-3.5 w-3.5 text-emerald-400" /> Take Profit
					</span>
					<span class="font-semibold text-emerald-400">
						${formatPrice(signal.takeProfit)}
						<span class="text-[10px] font-normal text-emerald-400/80">(+{tpPercent}%)</span>
					</span>
				</div>

				<!-- Position Sizing & Pre-Flight Checklist Buttons -->
				<div class="mt-1 grid grid-cols-2 gap-2">
					<button
						type="button"
						onclick={() => (isCalculatorOpen = true)}
						class="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-sky-800/80 bg-sky-950/40 py-2 font-mono text-xs font-semibold text-sky-300 transition-all hover:bg-sky-900/50 hover:text-white"
					>
						<Calculator class="h-3.5 w-3.5 text-sky-400" />
						<span>Size & Risk</span>
					</button>

					<button
						type="button"
						onclick={() => (isChecklistOpen = true)}
						class="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-emerald-800/80 bg-emerald-950/40 py-2 font-mono text-xs font-semibold text-emerald-300 transition-all hover:bg-emerald-900/50 hover:text-white"
					>
						<CheckSquare class="h-3.5 w-3.5 text-emerald-400" />
						<span>Trade Checklist</span>
					</button>
				</div>
			</div>
		{:else}
			<div
				class="flex flex-col gap-2 rounded-lg border border-zinc-800/60 bg-zinc-950/40 p-3 text-center text-xs text-zinc-500"
			>
				<span>No active trade trigger at current candle. Awaiting confirmation.</span>
				<div class="mt-1 flex items-center justify-center gap-2">
					<button
						type="button"
						onclick={() => (isCalculatorOpen = true)}
						class="flex cursor-pointer items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1 font-mono text-[10px] text-zinc-400 transition-colors hover:text-zinc-200"
					>
						<Calculator class="h-3 w-3" /> Calculator
					</button>
					<button
						type="button"
						onclick={() => (isChecklistOpen = true)}
						class="flex cursor-pointer items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1 font-mono text-[10px] text-zinc-400 transition-colors hover:text-zinc-200"
					>
						<CheckSquare class="h-3 w-3" /> Trade Checklist
					</button>
				</div>
			</div>
		{/if}

		<PositionSizeCalculator
			bind:isOpen={isCalculatorOpen}
			symbol={signal?.symbol || 'BTCUSDT'}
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

		<!-- Score Breakdown Mini Bars -->
		{#if signal?.scoreBreakdown}
			<div class="flex flex-col gap-1.5 border-t border-zinc-800/80 pt-2 text-[11px]">
				<span class="text-[9px] font-semibold tracking-wider text-zinc-500 uppercase"
					>Quality Breakdown</span
				>
				<div class="grid grid-cols-2 gap-x-4 gap-y-1 text-[10px] text-zinc-400 sm:text-[11px]">
					<div class="flex items-center justify-between">
						<span>Trend (20%):</span>
						<span class="font-mono font-medium text-zinc-200"
							>{signal.scoreBreakdown.trend}/100</span
						>
					</div>
					<div class="flex items-center justify-between">
						<span>Structure (20%):</span>
						<span class="font-mono font-medium text-zinc-200"
							>{signal.scoreBreakdown.structure}/100</span
						>
					</div>
					<div class="flex items-center justify-between">
						<span>Momentum (15%):</span>
						<span class="font-mono font-medium text-zinc-200"
							>{signal.scoreBreakdown.momentum}/100</span
						>
					</div>
					<div class="flex items-center justify-between">
						<span>Volume (15%):</span>
						<span class="font-mono font-medium text-zinc-200"
							>{signal.scoreBreakdown.volume}/100</span
						>
					</div>
					<div class="flex items-center justify-between">
						<span>Derivatives (10%):</span>
						<span class="font-mono font-medium text-zinc-200"
							>{signal.scoreBreakdown.derivatives}/100</span
						>
					</div>
					<div class="flex items-center justify-between">
						<span>Volatility (10%):</span>
						<span class="font-mono font-medium text-zinc-200"
							>{signal.scoreBreakdown.volatility}/100</span
						>
					</div>
					<div class="flex items-center justify-between">
						<span>HTF Consensus (10%):</span>
						<span class="font-mono font-medium text-zinc-200"
							>{signal.scoreBreakdown.consensus}/100</span
						>
					</div>
				</div>
			</div>
		{/if}
	</CardContent>
</Card>
