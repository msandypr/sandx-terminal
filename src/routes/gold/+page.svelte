<script lang="ts">
	import { onMount } from 'svelte';
	import { marketStore } from '$lib/stores/market.svelte';
	import { isGoldSymbol } from '$lib/types/market';
	import PriceChart from '$lib/components/charts/PriceChart.svelte';

	onMount(() => {
		if (!isGoldSymbol(marketStore.symbol)) {
			marketStore.setSymbol('PAXGUSDT', marketStore.timeframe, 'binance_spot');
		}
	});
</script>

<svelte:head>
	<title>Gold Chart (XAU) · SANDX Terminal</title>
</svelte:head>

<div class="h-full w-full">
	<PriceChart
		candles={marketStore.candles}
		indicators={marketStore.indicators}
		signal={marketStore.signal}
		levels={marketStore.levels}
		latestTick={marketStore.latestCandleTick}
		assetMode="gold"
	/>
</div>
