<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { resolve } from '$app/paths';
	import { marketStore } from '$lib/stores/market.svelte';
	import { EXCHANGE_META } from '$lib/types/market';
	import { getWorldMarketStatus } from '$lib/analysis/session';
	import { RefreshCw, Radio, Search, ChevronDown, Menu } from 'lucide-svelte';
	import SymbolSearchModal from '$lib/components/market/SymbolSearchModal.svelte';
	import Sheet from '$lib/components/ui/sheet/sheet.svelte';
	import NavigationContent from './NavigationContent.svelte';
	import { formatPrice } from '$lib/utils';

	let isSearchOpen = $state(false);
	let isMobileDrawerOpen = $state(false);
	let nowMs = $state(Date.now());
	let clockTimer: ReturnType<typeof setInterval> | null = null;

	onMount(() => {
		clockTimer = setInterval(() => {
			nowMs = Date.now();
		}, 1000);
	});

	onDestroy(() => {
		if (clockTimer) clearInterval(clockTimer);
	});

	let formattedPrice = $derived(
		marketStore.currentPrice > 0 ? `$${formatPrice(marketStore.currentPrice)}` : '---'
	);

	let priceChange = $derived(
		marketStore.derivatives ? marketStore.derivatives.priceChangePercent24h : 0
	);

	let isPositive = $derived(priceChange >= 0);

	let worldMarkets = $derived(getWorldMarketStatus(nowMs).markets);

	let wibClock = $derived(
		new Date(nowMs).toLocaleTimeString('id-ID', {
			timeZone: 'Asia/Jakarta',
			hour12: false,
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit'
		})
	);

	let wibDate = $derived(
		new Date(nowMs)
			.toLocaleDateString('id-ID', {
				timeZone: 'Asia/Jakarta',
				weekday: 'short',
				day: '2-digit',
				month: 'short'
			})
			.toUpperCase()
	);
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

<header
	class="flex h-14 w-full shrink-0 items-center border-b border-zinc-800 bg-zinc-950 text-xs text-zinc-200"
>
	<div
		class="flex h-full shrink-0 items-center gap-1.5 px-2 sm:gap-3 sm:px-4 lg:w-60 lg:shrink-0 lg:border-r lg:border-zinc-800"
	>
		<button
			onclick={() => (isMobileDrawerOpen = true)}
			class="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 lg:hidden"
			aria-label="Open navigation menu"
		>
			<Menu class="h-4 w-4" />
		</button>

		<a
			href={resolve('/')}
			class="flex shrink-0 items-center gap-1.5 transition-opacity hover:opacity-90 sm:gap-2"
		>
			<img src="/sandx-logo.png" alt="SANDX" class="h-6 w-auto shrink-0 object-contain sm:h-7" />
			<div class="hidden items-baseline gap-1.5 sm:flex">
				<span class="font-mono text-sm font-bold tracking-wider text-zinc-100">SANDX</span>
				<span class="hidden font-mono text-[9px] tracking-widest text-zinc-500 uppercase md:inline">
					TERMINAL
				</span>
			</div>
		</a>
	</div>

	<div
		class="flex h-full min-w-0 flex-1 items-center justify-between gap-2 overflow-hidden px-2 sm:px-4"
	>
		<div class="flex min-w-0 shrink items-center gap-1.5 sm:gap-3">
			<button
				onclick={() => (isSearchOpen = true)}
				class="flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900/60 px-2 py-1.5 transition-colors hover:border-zinc-700 hover:bg-zinc-800 sm:gap-2 sm:px-2.5"
				title="Search & Switch Coin (⌘K)"
			>
				<Search class="h-3 w-3 text-zinc-400 sm:h-3.5 sm:w-3.5" />
				<span class="font-mono text-xs font-bold text-zinc-100 sm:text-sm"
					>{marketStore.symbol}</span
				>
				<span
					class="py-0.2 hidden rounded border border-zinc-700/50 bg-zinc-800 px-1.5 font-mono text-[9px] font-medium text-amber-300 md:inline"
				>
					{EXCHANGE_META[marketStore.exchange].badge}
				</span>
				<ChevronDown class="h-3 w-3 text-zinc-500" />
			</button>

			<div class="flex shrink-0 items-center gap-1 sm:gap-2">
				<div class="flex items-center gap-0.5 font-mono sm:gap-1">
					{#if marketStore.lastTickDirection === 'UP'}
						<span class="text-[9px] text-emerald-400 sm:text-[10px]">▲</span>
					{:else if marketStore.lastTickDirection === 'DOWN'}
						<span class="text-[9px] text-rose-400 sm:text-[10px]">▼</span>
					{/if}
					<span
						class="text-xs font-bold transition-all duration-150 sm:text-base {marketStore.lastTickDirection ===
						'UP'
							? 'text-emerald-400'
							: marketStore.lastTickDirection === 'DOWN'
								? 'text-rose-400'
								: 'text-zinc-100'}"
					>
						{formattedPrice}
					</span>
				</div>
				<span
					class="rounded px-1 py-0.5 font-mono text-[9px] font-medium sm:px-1.5 sm:text-[11px] {isPositive
						? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-400'
						: 'border border-rose-500/30 bg-rose-500/15 text-rose-400'}"
				>
					{isPositive ? '+' : ''}{priceChange.toFixed(2)}%
				</span>
			</div>
		</div>

		<!-- World Market Session Pills + WIB Clock + WS Status -->
		<div class="flex shrink-0 items-center gap-2 sm:gap-3">
			<div class="hidden items-center gap-1.5 font-mono text-[10px] xl:flex">
				{#each worldMarkets as m (m.name)}
					<span
						class="flex items-center gap-1 rounded-full border px-2 py-0.5 {m.isOpen
							? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
							: 'border-zinc-800 bg-zinc-900/60 text-zinc-500'}"
					>
						<span
							class="inline-block h-1.5 w-1.5 rounded-full {m.isOpen
								? 'bg-emerald-400'
								: 'bg-zinc-600'}"
						></span>
						<span>{m.name}</span>
					</span>
				{/each}
			</div>

			<div class="hidden flex-col items-end font-mono leading-tight md:flex">
				<span class="text-xs font-bold text-zinc-100">{wibClock}</span>
				<span class="text-[9px] text-zinc-500">{wibDate} · WIB</span>
			</div>

			<div
				class="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/60 px-1.5 py-1 font-mono text-[10px] sm:px-2"
				title="WebSocket: {marketStore.wsStatus}"
			>
				<Radio
					class="h-3 w-3 {marketStore.wsStatus === 'CONNECTED'
						? 'animate-pulse text-emerald-400'
						: marketStore.wsStatus === 'CONNECTING'
							? 'text-amber-400'
							: 'text-rose-400'}"
				/>
				<span class="hidden text-zinc-400 uppercase sm:inline">
					{marketStore.wsStatus === 'CONNECTED' && marketStore.wsLatencyMs !== null
						? `${marketStore.wsLatencyMs}ms`
						: marketStore.wsStatus}
				</span>
			</div>

			<button
				onclick={() => marketStore.fetchMarketData()}
				disabled={marketStore.loading}
				class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900/60 text-zinc-400 transition-colors hover:border-zinc-700 hover:text-zinc-100 disabled:opacity-50 sm:h-8 sm:w-8"
				title="Refresh data"
			>
				<RefreshCw
					class="h-3 w-3 sm:h-3.5 sm:w-3.5 {marketStore.loading
						? 'animate-spin text-zinc-200'
						: ''}"
				/>
			</button>
		</div>
	</div>
</header>
