<script lang="ts">
	import type { Timeframe, TimeframeAnalysis } from '$lib/types/market';
	import { TrendingUp, TrendingDown, Minus } from 'lucide-svelte';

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

	let summaryText = $derived(
		bullCount >= 3
			? `${bullCount} dari ${total} mengarah naik`
			: bearCount >= 3
				? `${bearCount} dari ${total} mengarah turun`
				: 'Arah antar timeframe masih campuran'
	);

	let summaryColor = $derived(
		bullCount >= 3 ? 'text-[#30d158]' : bearCount >= 3 ? 'text-[#ff453a]' : 'text-[#98989d]'
	);
</script>

<section class="flex flex-col gap-3 rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-5">
	<div class="flex flex-wrap items-baseline justify-between gap-2">
		<h2 class="text-[15px] font-semibold text-white">Arah tiap timeframe</h2>
		<span class="text-[12px] font-medium {summaryColor}">{summaryText}</span>
	</div>

	<div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
		{#each mtfAnalysis as item (item.timeframe)}
			{@const isCurrent = activeTimeframe === item.timeframe}
			<button
				type="button"
				onclick={() => onSelectTimeframe?.(item.timeframe)}
				class="flex flex-col items-center justify-center gap-1.5 rounded-2xl px-3 py-3 text-center transition-colors focus-visible:ring-2 focus-visible:ring-[#0a84ff] focus-visible:outline-none {isCurrent
					? 'bg-[#0a84ff] text-white'
					: 'bg-[#141416] text-[#d1d1d6] hover:bg-[#2c2c2e]'}"
			>
				<span class="text-[12px] font-semibold tabular-nums">{item.timeframe.toUpperCase()}</span>

				<div class="flex items-center gap-1 text-[13px] font-medium">
					{#if item.bias === 'BULLISH'}
						<TrendingUp
							class="h-3.5 w-3.5 {isCurrent ? 'text-white' : 'text-[#30d158]'}"
							aria-hidden="true"
						/>
						<span class={isCurrent ? 'text-white' : 'text-[#30d158]'}>Naik</span>
					{:else if item.bias === 'BEARISH'}
						<TrendingDown
							class="h-3.5 w-3.5 {isCurrent ? 'text-white' : 'text-[#ff453a]'}"
							aria-hidden="true"
						/>
						<span class={isCurrent ? 'text-white' : 'text-[#ff453a]'}>Turun</span>
					{:else}
						<Minus
							class="h-3.5 w-3.5 {isCurrent ? 'text-white/80' : 'text-[#8e8e93]'}"
							aria-hidden="true"
						/>
						<span class={isCurrent ? 'text-white/90' : 'text-[#8e8e93]'}>Netral</span>
					{/if}
				</div>
			</button>
		{/each}
	</div>
</section>
