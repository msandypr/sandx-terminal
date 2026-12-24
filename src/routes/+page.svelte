<script lang="ts">
	import { marketStore } from '$lib/stores/market.svelte';
	import PriceChart from '$lib/components/charts/PriceChart.svelte';
	import SymbolSearchModal from '$lib/components/market/SymbolSearchModal.svelte';

	let isSearchOpen = $state(false);
</script>

<SymbolSearchModal bind:isOpen={isSearchOpen} />

<div class="h-full w-full">
	<PriceChart
		candles={marketStore.candles}
		indicators={marketStore.indicators}
		signal={marketStore.signal}
		levels={marketStore.levels}
		latestTick={marketStore.latestCandleTick}
		onOpenSearch={() => (isSearchOpen = true)}
	/>
</div>
