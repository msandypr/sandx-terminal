<script lang="ts">
	import type { Timeframe, TimeframeAnalysis } from '$lib/types/market';
	import { TrendingUp, TrendingDown, Minus, Layers } from 'lucide-svelte';
	import { Card, CardContent } from '$lib/components/ui/card';

	let {
		mtfAnalysis = [],
		activeTimeframe = '1h',
		onSelectTimeframe
	}: {
		mtfAnalysis: TimeframeAnalysis[];
		activeTimeframe: string;
		onSelectTimeframe?: (tf: Timeframe) => void;
	} = $props();

	let bullCount = $derived(mtfAnalysis.filter((m) => m.bias === 'BULLISH').length);
	let bearCount = $derived(mtfAnalysis.filter((m) => m.bias === 'BEARISH').length);
	let total = $derived(mtfAnalysis.length || 4);

	let consensusLabel = $derived(
		bullCount >= 3
			? 'STRONG BULL'
			: bearCount >= 3
				? 'STRONG BEAR'
				: bullCount === 2 && bearCount === 2
					? 'BALANCED'
					: 'MIXED'
	);
</script>

<Card class="border-zinc-800/80 bg-zinc-900/50">
	<CardContent class="flex flex-col gap-2.5 p-3.5 text-xs text-zinc-200 sm:p-4">
		<!-- Header -->
		<div class="flex items-center justify-between border-b border-zinc-800/80 pb-2">
			<div class="flex items-center gap-2">
				<Layers class="h-4 w-4 text-zinc-400" />
				<span class="font-semibold tracking-wide text-zinc-200">MTF CONSENSUS</span>
			</div>
			<span
				class="font-mono text-[11px] font-semibold {bullCount >= 3
					? 'text-emerald-400'
					: bearCount >= 3
						? 'text-rose-400'
						: 'text-zinc-400'}"
			>
				{consensusLabel} ({bullCount}/{total} BULL)
			</span>
		</div>

		<!-- Timeframe Buttons (Touch-friendly 4-column grid) -->
		<div class="grid grid-cols-4 gap-2">
			{#each mtfAnalysis as item (item.timeframe)}
				{@const isCurrent = activeTimeframe === item.timeframe}
				<button
					onclick={() => onSelectTimeframe?.(item.timeframe)}
					class="flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-lg border p-1.5 text-center font-mono transition-colors {isCurrent
						? 'border-zinc-600 bg-zinc-800 text-zinc-100 shadow-xs'
						: 'border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700 hover:bg-zinc-900'}"
				>
					<span class="text-[11px] font-bold {isCurrent ? 'text-zinc-100' : 'text-zinc-400'}"
						>{item.timeframe.toUpperCase()}</span
					>

					<div class="my-0.5 flex items-center gap-0.5">
						{#if item.bias === 'BULLISH'}
							<TrendingUp class="h-3 w-3 text-emerald-400" />
							<span class="text-[10px] font-semibold text-emerald-400">BULL</span>
						{:else if item.bias === 'BEARISH'}
							<TrendingDown class="h-3 w-3 text-rose-400" />
							<span class="text-[10px] font-semibold text-rose-400">BEAR</span>
						{:else}
							<Minus class="h-3 w-3 text-zinc-500" />
							<span class="text-[10px] font-semibold text-zinc-500">NEUT</span>
						{/if}
					</div>

					<div class="mt-0.5 h-1 w-full overflow-hidden rounded-full bg-zinc-800/80">
						<div
							class="h-full transition-all duration-300 {item.bias === 'BULLISH'
								? 'bg-emerald-500'
								: item.bias === 'BEARISH'
									? 'bg-rose-500'
									: 'bg-zinc-600'}"
							style="width: {item.score}%"
						></div>
					</div>
				</button>
			{/each}
		</div>
	</CardContent>
</Card>
