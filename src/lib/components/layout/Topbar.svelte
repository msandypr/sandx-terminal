<script lang="ts">
	import { marketStore } from '$lib/stores/market.svelte';
	import { RefreshCw, Radio, Search, ChevronDown, Menu } from 'lucide-svelte';
	import SymbolSearchModal from '$lib/components/market/SymbolSearchModal.svelte';
	import Sheet from '$lib/components/ui/sheet/sheet.svelte';
	import NavigationContent from './NavigationContent.svelte';
	import { formatPrice } from '$lib/utils';

	let isSearchOpen = $state(false);
	let isMobileDrawerOpen = $state(false);

	let formattedPrice = $derived(
		marketStore.currentPrice > 0 ? `$${formatPrice(marketStore.currentPrice)}` : '---'
	);

	let priceChange = $derived(
		marketStore.derivatives ? marketStore.derivatives.priceChangePercent24h : 0
	);

	let isPositive = $derived(priceChange >= 0);
</script>

<SymbolSearchModal bind:isOpen={isSearchOpen} />

<Sheet bind:isOpen={isMobileDrawerOpen} title="SANDX Terminal">
	<NavigationContent
		onItemClick={() => (isMobileDrawerOpen = false)}
		onOpenSearch={() => {
			isMobileDrawerOpen = false;
			isSearchOpen = true;
		}}
	/>
</Sheet>

<header class="flex h-14 w-full items-center border-b border-zinc-800 bg-zinc-950 text-xs text-zinc-200 shrink-0">
	<!-- Left: Sidebar Header / Logo (Aligned with Sidebar width w-60 and vertical border) -->
	<div class="flex h-full items-center gap-1.5 sm:gap-3 px-2 sm:px-4 lg:w-60 lg:shrink-0 lg:border-r lg:border-zinc-800 shrink-0">
		<!-- Hamburger Menu for Mobile / Tablet -->
		<button
			onclick={() => (isMobileDrawerOpen = true)}
			class="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 lg:hidden transition-colors cursor-pointer shrink-0"
			aria-label="Open navigation menu"
		>
			<Menu class="h-4 w-4" />
		</button>

		<!-- Logo / Branding -->
		<a href="/" class="flex items-center gap-1.5 sm:gap-2 hover:opacity-90 transition-opacity shrink-0">
			<img
				src="/sandx-logo.png"
				alt="SANDX"
				class="h-6 sm:h-7 w-auto object-contain shrink-0"
			/>
			<div class="hidden sm:flex items-baseline gap-1.5">
				<span class="font-bold tracking-wider text-zinc-100 font-mono text-sm">SANDX</span>
				<span class="text-[9px] text-zinc-500 font-mono uppercase tracking-widest hidden md:inline">TERMINAL</span>
			</div>
		</a>
	</div>

	<!-- Main Header Area: Placed outside sidebar column, aligned with main content -->
	<div class="flex h-full flex-1 items-center justify-between px-2 sm:px-4 min-w-0 gap-1.5 sm:gap-3 overflow-hidden">
		<!-- Left: Symbol Selector & Live Price -->
		<div class="flex items-center gap-1.5 sm:gap-3 min-w-0 shrink">
			<!-- Dynamic Symbol Selector (Clickable to open Search) -->
			<button
				onclick={() => (isSearchOpen = true)}
				class="flex items-center gap-1 sm:gap-2 rounded-lg border border-zinc-800 bg-zinc-900/60 px-2 sm:px-2.5 py-1.5 transition-colors hover:border-zinc-700 hover:bg-zinc-800 cursor-pointer shrink-0"
				title="Search & Switch Coin (⌘K)"
			>
				<Search class="h-3 w-3 sm:h-3.5 sm:w-3.5 text-zinc-400" />
				<span class="font-bold font-mono text-zinc-100 text-xs sm:text-sm">{marketStore.symbol}</span>
				<span class="hidden md:inline rounded bg-zinc-800 px-1 py-0.2 text-[8px] sm:text-[9px] font-mono font-medium text-zinc-400 border border-zinc-700/50">BYBIT</span>
				<ChevronDown class="h-3 w-3 text-zinc-500" />
			</button>

			<!-- Live Price with semantic flash animation -->
			<div class="flex items-center gap-1 sm:gap-2 shrink-0">
				<div class="flex items-center gap-0.5 sm:gap-1 font-mono">
					{#if marketStore.lastTickDirection === 'UP'}
						<span class="text-[9px] sm:text-[10px] text-emerald-400">▲</span>
					{:else if marketStore.lastTickDirection === 'DOWN'}
						<span class="text-[9px] sm:text-[10px] text-rose-400">▼</span>
					{/if}
					<span class="text-xs sm:text-base font-bold transition-all duration-150 {marketStore.lastTickDirection === 'UP' ? 'text-emerald-400' : marketStore.lastTickDirection === 'DOWN' ? 'text-rose-400' : 'text-zinc-100'}">
						{formattedPrice}
					</span>
				</div>
				<span class="rounded px-1 sm:px-1.5 py-0.5 text-[9px] sm:text-[11px] font-mono font-medium {isPositive ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'}">
					{isPositive ? '+' : ''}{priceChange.toFixed(2)}%
				</span>
			</div>
		</div>

		<!-- Right Actions: WS Status Badge + Refresh -->
		<div class="flex items-center gap-1.5 sm:gap-3 shrink-0">
			<!-- WS Status Badge -->
			<div class="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/60 px-1.5 py-1 sm:px-2 text-[10px] font-mono" title="WebSocket: {marketStore.wsStatus}">
				<Radio class="h-3 w-3 {marketStore.wsStatus === 'CONNECTED' ? 'text-emerald-400 animate-pulse' : marketStore.wsStatus === 'CONNECTING' ? 'text-amber-400' : 'text-rose-400'}" />
				<span class="hidden sm:inline uppercase text-zinc-400">{marketStore.wsStatus}</span>
			</div>

			<!-- Refresh Button -->
			<button
				onclick={() => marketStore.fetchMarketData()}
				disabled={marketStore.loading}
				class="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900/60 text-zinc-400 transition-colors hover:border-zinc-700 hover:text-zinc-100 disabled:opacity-50 cursor-pointer"
				title="Refresh data & re-calculate signal"
			>
				<RefreshCw class="h-3 w-3 sm:h-3.5 sm:w-3.5 {marketStore.loading ? 'animate-spin text-zinc-200' : ''}" />
			</button>
		</div>
	</div>
</header>
