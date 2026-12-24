<script lang="ts">
	import type { Signal } from '$lib/types/signal';
	import { marketStore } from '$lib/stores/market.svelte';
	import { EXCHANGE_META, type DerivativesData } from '$lib/types/market';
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
		derivatives ? `$${(derivatives.openInterestValue / 1_000_000_000).toFixed(2)}B` : 'N/A'
	);
</script>

<div class="grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-2">
	<!-- Reasons & Risks Column -->
	<Card class="border-zinc-800/80 bg-zinc-900/50">
		<CardContent class="flex flex-col gap-3 p-3.5 text-xs text-zinc-200 sm:p-4">
			<div class="flex items-center gap-2 border-b border-zinc-800/80 pb-2">
				<Zap class="h-4 w-4 text-zinc-400" />
				<span class="font-semibold tracking-wider text-zinc-200 uppercase">Why This Signal?</span>
			</div>

			{#if signal && signal.reasons.length > 0}
				<ul class="flex flex-col gap-1.5 text-[11px]">
					{#each signal.reasons as reason, idx (`${idx}-${reason}`)}
						<li class="flex items-start gap-2 text-zinc-300">
							<CheckCircle2 class="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
							<span>{reason}</span>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="text-[11px] text-zinc-500 italic">No specific triggers active.</p>
			{/if}

			<!-- Risk Factors -->
			<div class="mt-1 flex items-center gap-2 border-t border-zinc-800/80 pt-3">
				<AlertTriangle class="h-4 w-4 text-amber-400" />
				<span class="font-semibold tracking-wider text-amber-300 uppercase"
					>Identified Risk Factors</span
				>
			</div>

			{#if signal && signal.risks.length > 0}
				<ul class="flex flex-col gap-1.5 text-[11px]">
					{#each signal.risks as risk, idx (`${idx}-${risk}`)}
						<li class="flex items-start gap-2 text-amber-300/90">
							<AlertTriangle class="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
							<span>{risk}</span>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="text-[11px] text-zinc-500 italic">No immediate severe risk flags identified.</p>
			{/if}
		</CardContent>
	</Card>

	<!-- Derivatives & Market Data Column -->
	<Card class="border-zinc-800/80 bg-zinc-900/50">
		<CardContent class="flex flex-col gap-3 p-3.5 text-xs text-zinc-200 sm:p-4">
			<div class="flex items-center gap-2 border-b border-zinc-800/80 pb-2">
				<Activity class="h-4 w-4 text-zinc-400" />
				<span class="font-semibold tracking-wider text-zinc-200 uppercase"
					>Derivatives Context ({EXCHANGE_META[marketStore.exchange].label})</span
				>
			</div>

			<div class="grid grid-cols-2 gap-2 font-mono text-[11px]">
				<div class="rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5">
					<span class="text-[9px] tracking-wider text-zinc-500 uppercase">Open Interest</span>
					<div class="text-sm font-semibold text-zinc-100">{formattedOI}</div>
					<span class="text-[10px] text-zinc-400"
						>{derivatives?.openInterest?.toLocaleString() ?? 0}
						{signal?.symbol.replace('USDT', '')}</span
					>
				</div>

				<div class="rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5">
					<span class="text-[9px] tracking-wider text-zinc-500 uppercase">Funding Rate (8h)</span>
					<div
						class="text-sm font-semibold {derivatives && derivatives.fundingRate > 0.0003
							? 'text-amber-400'
							: derivatives && derivatives.fundingRate < 0
								? 'text-emerald-400'
								: 'text-zinc-200'}"
					>
						{fundingRatePct}%
					</div>
					<span class="text-[10px] text-zinc-500">Auto-settled</span>
				</div>

				<div class="rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5">
					<span class="text-[9px] tracking-wider text-zinc-500 uppercase">Mark Price</span>
					<div class="text-sm font-semibold text-zinc-100">
						${formatPrice(derivatives?.markPrice)}
					</div>
					<span class="text-[10px] text-zinc-500">Idx: ${formatPrice(derivatives?.indexPrice)}</span
					>
				</div>

				<div class="rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5">
					<span class="text-[9px] tracking-wider text-zinc-500 uppercase">24h Range</span>
					<div class="truncate text-xs font-semibold text-zinc-100 sm:text-sm">
						${formatPrice(derivatives?.low24h)} - ${formatPrice(derivatives?.high24h)}
					</div>
					<span
						class="text-[10px] font-semibold {derivatives && derivatives.priceChangePercent24h >= 0
							? 'text-emerald-400'
							: 'text-rose-400'}"
					>
						{derivatives && derivatives.priceChangePercent24h >= 0
							? '+'
							: ''}{derivatives?.priceChangePercent24h?.toFixed(2) ?? '0.00'}%
					</span>
				</div>
			</div>

			<!-- Market Regime & Active Setup Summary -->
			<div
				class="mt-1 rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5 text-[11px] text-zinc-300"
			>
				<div class="flex items-center justify-between">
					<span class="font-mono text-[9px] tracking-wider text-zinc-500 uppercase"
						>Market Regime:</span
					>
					<span
						class="font-semibold {signal?.regime === 'TRENDING_BULL'
							? 'text-emerald-400'
							: signal?.regime === 'TRENDING_BEAR'
								? 'text-rose-400'
								: 'text-zinc-200'}">{signal?.regime ?? 'ANALYZING'}</span
					>
				</div>
				<div class="mt-1 flex items-center justify-between">
					<span class="font-mono text-[9px] tracking-wider text-zinc-500 uppercase"
						>Active Strategy:</span
					>
					<span class="font-semibold text-zinc-200">{signal?.strategy ?? 'None'}</span>
				</div>
			</div>
		</CardContent>
	</Card>
</div>
