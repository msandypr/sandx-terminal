<script lang="ts">
	import { onMount } from 'svelte';
	import { marketStore } from '$lib/stores/market.svelte';
	import { isGoldSymbol } from '$lib/types/market';
	import PriceChart from '$lib/components/charts/PriceChart.svelte';
	import SymbolSearchModal from '$lib/components/market/SymbolSearchModal.svelte';

	let isSearchOpen = $state(false);

	onMount(() => {
		if (isGoldSymbol(marketStore.symbol)) {
			marketStore.setSymbol(marketStore.lastCryptoSymbol || 'BTCUSDT');
		}
	});
</script>

<svelte:head>
	<title>Crypto Chart · SANDX Terminal</title>
</svelte:head>

<SymbolSearchModal bind:isOpen={isSearchOpen} />

<div class="h-full w-full">
	<PriceChart
		candles={marketStore.candles}
		indicators={marketStore.indicators}
		signal={marketStore.signal}
		levels={marketStore.levels}
		latestTick={marketStore.latestCandleTick}
		assetMode="crypto"
		onOpenSearch={() => (isSearchOpen = true)}
	/>
</div>
