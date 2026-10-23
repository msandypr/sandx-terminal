<script lang="ts">
	import type { Signal } from '$lib/types/signal';
	import type { DerivativesData } from '$lib/types/market';
	import { CheckCircle2, AlertTriangle, Activity, Zap } from 'lucide-svelte';
	import { Card, CardContent } from '$lib/components/ui/card';
	import { formatPrice } from '$lib/utils';

	let {
		signal = null,
		derivatives = null
	}: {
		signal: Signal | null;
		derivatives: DerivativesData | null;
	} = $props();

	let fundingRatePct = $derived(
		derivatives ? (derivatives.fundingRate * 100).toFixed(4) : '0.0000'
	);

	let formattedOI = $derived(
		derivatives
			? `$${(derivatives.openInterestValue / 1_000_000_000).toFixed(2)}B`
			: 'N/A'
	);
</script>

<div class="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
	<!-- Reasons & Risks Column -->
	<Card class="border-zinc-800/80 bg-zinc-900/50">
		<CardContent class="flex flex-col gap-3 p-3.5 sm:p-4 text-xs text-zinc-200">
			<div class="flex items-center gap-2 border-b border-zinc-800/80 pb-2">
				<Zap class="h-4 w-4 text-zinc-400" />
				<span class="font-semibold uppercase tracking-wider text-zinc-200">Why This Signal?</span>
			</div>

			{#if signal && signal.reasons.length > 0}
				<ul class="flex flex-col gap-1.5 text-[11px]">
					{#each signal.reasons as reason}
						<li class="flex items-start gap-2 text-zinc-300">
							<CheckCircle2 class="h-3.5 w-3.5 shrink-0 text-emerald-400 mt-0.5" />
							<span>{reason}</span>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="text-zinc-500 italic text-[11px]">No specific triggers active.</p>
			{/if}

			<!-- Risk Factors -->
			<div class="flex items-center gap-2 border-t border-zinc-800/80 pt-3 mt-1">
				<AlertTriangle class="h-4 w-4 text-amber-400" />
				<span class="font-semibold uppercase tracking-wider text-amber-300">Identified Risk Factors</span>
			</div>

			{#if signal && signal.risks.length > 0}
				<ul class="flex flex-col gap-1.5 text-[11px]">
					{#each signal.risks as risk}
						<li class="flex items-start gap-2 text-amber-300/90">
							<AlertTriangle class="h-3.5 w-3.5 shrink-0 text-amber-400 mt-0.5" />
							<span>{risk}</span>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="text-zinc-500 italic text-[11px]">No immediate severe risk flags identified.</p>
			{/if}
		</CardContent>
	</Card>

	<!-- Derivatives & Market Data Column -->
	<Card class="border-zinc-800/80 bg-zinc-900/50">
		<CardContent class="flex flex-col gap-3 p-3.5 sm:p-4 text-xs text-zinc-200">
			<div class="flex items-center gap-2 border-b border-zinc-800/80 pb-2">
				<Activity class="h-4 w-4 text-zinc-400" />
				<span class="font-semibold uppercase tracking-wider text-zinc-200">Derivatives Context (Bybit V5)</span>
			</div>

			<div class="grid grid-cols-2 gap-2 text-[11px] font-mono">
				<div class="rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5">
					<span class="text-[9px] text-zinc-500 uppercase tracking-wider">Open Interest</span>
					<div class="text-sm font-semibold text-zinc-100">{formattedOI}</div>
					<span class="text-[10px] text-zinc-400">{derivatives?.openInterest?.toLocaleString() ?? 0} {signal?.symbol.replace('USDT', '')}</span>
				</div>

				<div class="rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5">
					<span class="text-[9px] text-zinc-500 uppercase tracking-wider">Funding Rate (8h)</span>
					<div class="text-sm font-semibold {derivatives && derivatives.fundingRate > 0.0003 ? 'text-amber-400' : derivatives && derivatives.fundingRate < 0 ? 'text-emerald-400' : 'text-zinc-200'}">
						{fundingRatePct}%
					</div>
					<span class="text-[10px] text-zinc-500">Auto-settled</span>
				</div>

				<div class="rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5">
					<span class="text-[9px] text-zinc-500 uppercase tracking-wider">Mark Price</span>
					<div class="text-sm font-semibold text-zinc-100">${formatPrice(derivatives?.markPrice)}</div>
					<span class="text-[10px] text-zinc-500">Idx: ${formatPrice(derivatives?.indexPrice)}</span>
				</div>

				<div class="rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5">
					<span class="text-[9px] text-zinc-500 uppercase tracking-wider">24h Range</span>
					<div class="text-xs sm:text-sm font-semibold text-zinc-100 truncate">
						${formatPrice(derivatives?.low24h)} - ${formatPrice(derivatives?.high24h)}
					</div>
					<span class="text-[10px] font-semibold {derivatives && derivatives.priceChangePercent24h >= 0 ? 'text-emerald-400' : 'text-rose-400'}">
						{derivatives && derivatives.priceChangePercent24h >= 0 ? '+' : ''}{derivatives?.priceChangePercent24h?.toFixed(2) ?? '0.00'}%
					</span>
				</div>
			</div>

			<!-- Market Regime & Active Setup Summary -->
			<div class="rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5 text-[11px] text-zinc-300 mt-1">
				<div class="flex items-center justify-between">
					<span class="text-zinc-500 uppercase text-[9px] tracking-wider font-mono">Market Regime:</span>
					<span class="font-semibold {signal?.regime === 'TRENDING_BULL' ? 'text-emerald-400' : signal?.regime === 'TRENDING_BEAR' ? 'text-rose-400' : 'text-zinc-200'}">{signal?.regime ?? 'ANALYZING'}</span>
				</div>
				<div class="flex items-center justify-between mt-1">
					<span class="text-zinc-500 uppercase text-[9px] tracking-wider font-mono">Active Strategy:</span>
					<span class="font-semibold text-zinc-200">{signal?.strategy ?? 'None'}</span>
				</div>
			</div>
		</CardContent>
	</Card>
</div>
