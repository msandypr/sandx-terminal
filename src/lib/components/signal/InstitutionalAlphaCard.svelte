<script lang="ts">
	import type { InstitutionalAlpha } from '$lib/types/market';
	import { Card, CardContent } from '$lib/components/ui/card';
	import { Badge } from '$lib/components/ui/badge';
	import { Info, Sparkles, Clock } from 'lucide-svelte';
	import { formatPrice } from '$lib/utils';

	let {
		institutional = null
	}: {
		institutional?: InstitutionalAlpha | null;
	} = $props();

	let selectedTip = $state<string | null>(null);

	function toggleTip(key: string) {
		selectedTip = selectedTip === key ? null : key;
	}
</script>

<Card class="border-zinc-800/80 bg-zinc-900/50">
	<CardContent class="flex flex-col gap-3 p-3.5 text-xs text-zinc-200 sm:p-4">
		<!-- Header -->
		<div class="flex items-center justify-between border-b border-zinc-800/80 pb-2">
			<div class="flex items-center gap-2">
				<Sparkles class="h-4 w-4 text-sky-400" />
				<span class="font-semibold tracking-wide text-zinc-200">INSTITUTIONAL ORDER FLOW</span>
			</div>
			<span class="font-mono text-[10px] text-zinc-500">SMART MONEY CONFLUENCE</span>
		</div>

		<!-- 5 Clean Badges Grid -->
		<div class="grid grid-cols-1 gap-2 text-[11px] sm:grid-cols-2">
			<!-- 1. Delta OI Matrix -->
			<button
				onclick={() => toggleTip('oi')}
				class="flex cursor-pointer items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/60 p-2 text-left transition-colors hover:border-zinc-700"
			>
				<div class="flex flex-col gap-0.5">
					<span class="text-[9px] font-medium tracking-wider text-zinc-500 uppercase">Delta OI</span
					>
					{#if institutional?.deltaOi.type === 'LONG_BUILDUP'}
						<span class="font-mono font-bold text-emerald-400">LONG BUILDUP</span>
					{:else if institutional?.deltaOi.type === 'SHORT_COVERING'}
						<span class="font-mono font-bold text-amber-400">SHORT SQUEEZE</span>
					{:else if institutional?.deltaOi.type === 'SHORT_BUILDUP'}
						<span class="font-mono font-bold text-rose-400">SHORT BUILDUP</span>
					{:else if institutional?.deltaOi.type === 'LONG_LIQUIDATION'}
						<span class="font-mono font-bold text-amber-400">LONG FLUSH</span>
					{:else}
						<span class="font-mono font-medium text-zinc-400">NEUTRAL OI</span>
					{/if}
				</div>
				<Badge
					variant={institutional?.deltaOi.type === 'LONG_BUILDUP'
						? 'emerald'
						: institutional?.deltaOi.type === 'SHORT_BUILDUP'
							? 'rose'
							: institutional?.deltaOi.type === 'SHORT_COVERING'
								? 'amber'
								: 'secondary'}
					class="shrink-0 font-mono text-[10px]"
				>
					{institutional?.deltaOi.deltaOiPercent
						? `${institutional.deltaOi.deltaOiPercent > 0 ? '+' : ''}${institutional.deltaOi.deltaOiPercent}%`
						: '0%'}
				</Badge>
			</button>

			<!-- 2. RSI Divergence -->
			<button
				onclick={() => toggleTip('div')}
				class="flex cursor-pointer items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/60 p-2 text-left transition-colors hover:border-zinc-700"
			>
				<div class="flex flex-col gap-0.5">
					<span class="text-[9px] font-medium tracking-wider text-zinc-500 uppercase"
						>Divergence</span
					>
					{#if institutional?.divergence.type === 'HIDDEN_BULLISH'}
						<span class="font-mono font-bold text-emerald-400">HIDDEN BULL DIV</span>
					{:else if institutional?.divergence.type === 'REGULAR_BULLISH'}
						<span class="font-mono font-bold text-emerald-400">REGULAR BULL DIV</span>
					{:else if institutional?.divergence.type === 'HIDDEN_BEARISH'}
						<span class="font-mono font-bold text-rose-400">HIDDEN BEAR DIV</span>
					{:else if institutional?.divergence.type === 'REGULAR_BEARISH'}
						<span class="font-mono font-bold text-rose-400">REGULAR BEAR DIV</span>
					{:else}
						<span class="font-mono font-medium text-zinc-400">NO DIVERGENCE</span>
					{/if}
				</div>
				<Badge
					variant={institutional?.divergence.type.includes('BULL')
						? 'emerald'
						: institutional?.divergence.type.includes('BEAR')
							? 'rose'
							: 'secondary'}
					class="shrink-0 font-mono text-[10px]"
				>
					{institutional?.divergence.type === 'NONE' ? 'CLEAN' : 'SIGNAL'}
				</Badge>
			</button>

			<!-- 3. Liquidity Sweep (SFP) -->
			<button
				onclick={() => toggleTip('sfp')}
				class="flex cursor-pointer items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/60 p-2 text-left transition-colors hover:border-zinc-700"
			>
				<div class="flex flex-col gap-0.5">
					<span class="text-[9px] font-medium tracking-wider text-zinc-500 uppercase"
						>Liquidity Sweep</span
					>
					{#if institutional?.liquiditySweep.type === 'BULLISH_SFP'}
						<span class="font-mono font-bold text-emerald-400">BULLISH SFP</span>
					{:else if institutional?.liquiditySweep.type === 'BEARISH_SFP'}
						<span class="font-mono font-bold text-rose-400">BEARISH SFP</span>
					{:else}
						<span class="font-mono font-medium text-zinc-400">NO SWEEPS</span>
					{/if}
				</div>
				<Badge
					variant={institutional?.liquiditySweep.type === 'BULLISH_SFP'
						? 'emerald'
						: institutional?.liquiditySweep.type === 'BEARISH_SFP'
							? 'rose'
							: 'secondary'}
					class="shrink-0 font-mono text-[10px]"
				>
					{institutional?.liquiditySweep.sweepLevel
						? `$${formatPrice(institutional.liquiditySweep.sweepLevel)}`
						: 'NORMAL'}
				</Badge>
			</button>

			<!-- 4. Fair Value Gap (FVG) -->
			<button
				onclick={() => toggleTip('fvg')}
				class="flex cursor-pointer items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/60 p-2 text-left transition-colors hover:border-zinc-700"
			>
				<div class="flex flex-col gap-0.5">
					<span class="text-[9px] font-medium tracking-wider text-zinc-500 uppercase"
						>Nearest FVG</span
					>
					{#if institutional?.nearestFvg}
						<span
							class="font-mono font-bold {institutional.nearestFvg.type === 'BULLISH'
								? 'text-emerald-400'
								: 'text-rose-400'}"
						>
							{institutional.nearestFvg.type} FVG
						</span>
					{:else}
						<span class="font-mono font-medium text-zinc-400">BALANCED</span>
					{/if}
				</div>
				<Badge variant="secondary" class="shrink-0 font-mono text-[10px]">
					{institutional?.nearestFvg
						? `50%: $${formatPrice(institutional.nearestFvg.midpoint)}`
						: 'NONE'}
				</Badge>
			</button>
		</div>

		<!-- 5. Active Session Strip -->
		<div
			class="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-1.5 font-mono text-[11px]"
		>
			<div class="flex items-center gap-1.5 text-zinc-400">
				<Clock class="h-3.5 w-3.5 text-zinc-500" />
				<span>SESSION:</span>
				<span
					class="font-bold {institutional?.session.isHighVolumeWindow
						? 'text-sky-400'
						: 'text-zinc-300'}"
				>
					{institutional?.session.label ?? 'Calculating...'}
				</span>
			</div>
			{#if institutional?.session.isHighVolumeWindow}
				<span
					class="rounded border border-sky-500/30 bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-bold text-sky-400"
				>
					HIGH LIQUIDITY
				</span>
			{:else}
				<span class="text-[9px] text-zinc-500">NORMAL VOL</span>
			{/if}
		</div>

		<!-- Interactive Contextual Explanations (Appears on click) -->
		{#if selectedTip === 'oi'}
			<div
				class="animate-in fade-in rounded-lg border border-zinc-700/80 bg-zinc-800/70 p-2.5 text-[11px] text-zinc-300 duration-150"
			>
				<div class="mb-1 flex items-center gap-1 font-semibold text-zinc-100">
					<Info class="h-3.5 w-3.5 text-sky-400" /> Delta OI Matrix
				</div>
				<p>{institutional?.deltaOi.description}</p>
			</div>
		{:else if selectedTip === 'div'}
			<div
				class="animate-in fade-in rounded-lg border border-zinc-700/80 bg-zinc-800/70 p-2.5 text-[11px] text-zinc-300 duration-150"
			>
				<div class="mb-1 flex items-center gap-1 font-semibold text-zinc-100">
					<Info class="h-3.5 w-3.5 text-sky-400" /> RSI Divergence
				</div>
				<p>{institutional?.divergence.description}</p>
			</div>
		{:else if selectedTip === 'sfp'}
			<div
				class="animate-in fade-in rounded-lg border border-zinc-700/80 bg-zinc-800/70 p-2.5 text-[11px] text-zinc-300 duration-150"
			>
				<div class="mb-1 flex items-center gap-1 font-semibold text-zinc-100">
					<Info class="h-3.5 w-3.5 text-sky-400" /> Liquidity Sweep / SFP
				</div>
				<p>{institutional?.liquiditySweep.description}</p>
			</div>
		{:else if selectedTip === 'fvg'}
			<div
				class="animate-in fade-in rounded-lg border border-zinc-700/80 bg-zinc-800/70 p-2.5 text-[11px] text-zinc-300 duration-150"
			>
				<div class="mb-1 flex items-center gap-1 font-semibold text-zinc-100">
					<Info class="h-3.5 w-3.5 text-sky-400" /> Fair Value Gap (FVG)
				</div>
				<p>
					{institutional?.nearestFvg
						? `Zona ketidakseimbangan ${institutional.nearestFvg.type} antara $${formatPrice(institutional.nearestFvg.bottom)} s/d $${formatPrice(institutional.nearestFvg.top)}. Level 50% Consequent Encroachment berada di $${formatPrice(institutional.nearestFvg.midpoint)}.`
						: 'Tidak ada Fair Value Gap aktif yang belum terisi di dekat harga saat ini.'}
				</p>
			</div>
		{/if}
	</CardContent>
</Card>
