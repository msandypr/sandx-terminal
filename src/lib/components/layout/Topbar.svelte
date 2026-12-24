<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { resolve } from '$app/paths';
	import { marketStore } from '$lib/stores/market.svelte';
	import { EXCHANGE_META } from '$lib/types/market';
	import { getWorldMarketStatus } from '$lib/analysis/session';
	import { RefreshCw, Search, ChevronDown } from 'lucide-svelte';
	import SymbolSearchModal from '$lib/components/market/SymbolSearchModal.svelte';
	import SandxLogo from './SandxLogo.svelte';
	import { formatPrice } from '$lib/utils';

	let isSearchOpen = $state(false);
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
		new Date(nowMs).toLocaleDateString('id-ID', {
			timeZone: 'Asia/Jakarta',
			weekday: 'short',
			day: '2-digit',
			month: 'short'
		})
	);
</script>

<SymbolSearchModal bind:isOpen={isSearchOpen} />

<header
	class="flex h-13 w-full shrink-0 items-center border-b border-white/[0.08] bg-[#141416]/85 text-[#f5f5f7] backdrop-blur-xl backdrop-saturate-150 sm:h-14"
>
	<div
		class="flex h-full shrink-0 items-center px-3 sm:px-4 lg:w-60 lg:border-r lg:border-white/[0.08]"
	>
		<a
			href={resolve('/')}
			class="flex shrink-0 items-center rounded-lg transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-[#0a84ff] focus-visible:outline-none"
			aria-label="SANDX Terminal Dashboard"
		>
			<SandxLogo className="h-[22px] sm:h-7" />
		</a>
	</div>

	<div
		class="flex h-full min-w-0 flex-1 items-center justify-end gap-2 px-2.5 sm:justify-between sm:px-4"
	>
		<div class="flex min-w-0 shrink items-center gap-1.5 sm:gap-3.5">
			<button
				type="button"
				onclick={() => (isSearchOpen = true)}
				class="flex shrink-0 items-center gap-1.5 rounded-lg bg-[#2c2c2e] px-2 py-1 text-[12px] transition-colors hover:bg-[#3a3a3c] focus-visible:ring-2 focus-visible:ring-[#0a84ff] focus-visible:outline-none sm:gap-2 sm:px-2.5 sm:py-1.5 sm:text-[13px]"
				title="Cari & ganti coin (Cmd+K)"
			>
				<Search class="hidden h-3.5 w-3.5 text-[#98989d] sm:block" aria-hidden="true" />
				<span class="font-semibold tracking-tight text-white">
					<span class="sm:hidden">{marketStore.symbol.replace('USDT', '')}</span>
					<span class="hidden sm:inline">{marketStore.symbol}</span>
				</span>
				<span class="hidden text-[11px] font-medium text-[#98989d] md:inline">
					{EXCHANGE_META[marketStore.exchange].label}
				</span>
				<ChevronDown class="h-3 w-3 text-[#8e8e93] sm:h-3.5 sm:w-3.5" aria-hidden="true" />
			</button>

			<div class="flex shrink-0 items-center gap-1.5 sm:gap-2">
				<span
					class="text-[13px] font-semibold tracking-tight tabular-nums transition-colors duration-150 sm:text-[17px] {marketStore.lastTickDirection ===
					'UP'
						? 'text-[#30d158]'
						: marketStore.lastTickDirection === 'DOWN'
							? 'text-[#ff453a]'
							: 'text-white'}"
				>
					{formattedPrice}
				</span>
				<span
					class="hidden rounded-md px-1.5 py-0.5 text-[12px] font-semibold tabular-nums sm:inline-block {isPositive
						? 'bg-[#30d158]/15 text-[#30d158]'
						: 'bg-[#ff453a]/15 text-[#ff453a]'}"
				>
					{isPositive ? '+' : ''}{priceChange.toFixed(2)}%
				</span>
			</div>
		</div>

		<div class="flex shrink-0 items-center gap-1.5 sm:gap-3.5">
			<div class="hidden items-center gap-1 rounded-lg bg-[#1c1c1e] p-1 text-[11px] xl:flex">
				{#each worldMarkets as m (m.name)}
					<span
						class="flex items-center gap-1.5 rounded-md px-2 py-0.5 font-medium transition-colors {m.isOpen
							? 'bg-[#2c2c2e] text-white'
							: 'text-[#8e8e93]'}"
						title={m.isOpen ? `${m.name}: Buka` : `${m.name}: Tutup`}
					>
						<span
							class="inline-block h-2.5 w-[3px] rounded-full"
							style="background-color: {m.isOpen ? m.color : '#3a3a3c'}"
						></span>
						<span>{m.name}</span>
					</span>
				{/each}
			</div>

			<div class="hidden flex-col items-end leading-tight md:flex">
				<span class="text-[13px] font-semibold text-[#f5f5f7] tabular-nums">{wibClock}</span>
				<span class="text-[10px] text-[#8e8e93]">{wibDate} · WIB</span>
			</div>

			<span
				class="flex items-center gap-1.5 rounded-lg bg-[#1c1c1e] px-2 py-1 text-[11px] font-medium tabular-nums"
				title="Status WebSocket: {marketStore.wsStatus}"
			>
				<span
					class="inline-block h-2 w-2 rounded-full {marketStore.wsStatus === 'CONNECTED'
						? 'bg-[#30d158]'
						: marketStore.wsStatus === 'CONNECTING'
							? 'bg-[#ffd60a]'
							: 'bg-[#ff453a]'}"
				></span>
				<span class="hidden text-[#d1d1d6] sm:inline">
					{marketStore.wsStatus === 'CONNECTED'
						? marketStore.wsLatencyMs !== null
							? `Live · ${marketStore.wsLatencyMs}ms`
							: 'Live'
						: marketStore.wsStatus === 'CONNECTING'
							? 'Menghubungkan'
							: 'Offline'}
				</span>
			</span>

			<button
				type="button"
				onclick={() => marketStore.fetchMarketData()}
				disabled={marketStore.loading}
				class="flex h-7 w-7 items-center justify-center rounded-lg bg-[#2c2c2e] text-[#d1d1d6] transition-colors hover:bg-[#3a3a3c] hover:text-white focus-visible:ring-2 focus-visible:ring-[#0a84ff] focus-visible:outline-none disabled:opacity-50 sm:h-8 sm:w-8"
				aria-label="Muat ulang data pasar"
				title="Muat ulang data"
			>
				<RefreshCw
					class="h-3.5 w-3.5 {marketStore.loading ? 'animate-spin text-white' : ''}"
					aria-hidden="true"
				/>
			</button>
		</div>
	</div>
</header>
