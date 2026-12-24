<script lang="ts">
	import { onMount, onDestroy, untrack } from 'svelte';
	import { marketStore } from '$lib/stores/market.svelte';
	import { EXCHANGE_META } from '$lib/types/market';
	import { Search, X, TrendingUp, TrendingDown, Star } from 'lucide-svelte';
	import { formatPrice } from '$lib/utils';

	let {
		isOpen = $bindable(false)
	}: {
		isOpen: boolean;
	} = $props();

	type SymbolItem = {
		symbol: string;
		baseCoin: string;
		price: number;
		priceChangePercent24h: number;
		turnover24h: number;
	};

	let searchQuery = $state('');
	let symbolsList = $state<SymbolItem[]>([]);
	let loading = $state(false);
	let activeFilter = $state<'ALL' | 'GAINERS' | 'LOSERS'>('ALL');
	let selectedIndex = $state(0);
	let searchInputEl = $state<HTMLInputElement | null>(null);
	let wasOpen = false;
	let searchTimeout: ReturnType<typeof setTimeout> | null = null;

	onMount(() => {
		fetchSymbols();

		const handleKeyDown = (e: KeyboardEvent) => {
			if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
				e.preventDefault();
				isOpen = !isOpen;
			} else if (e.key === 'Escape' && isOpen) {
				isOpen = false;
			}
		};

		window.addEventListener('keydown', handleKeyDown);
		return () => window.removeEventListener('keydown', handleKeyDown);
	});

	onDestroy(() => {
		if (searchTimeout) clearTimeout(searchTimeout);
	});

	$effect(() => {
		const open = isOpen;
		if (open && !wasOpen) {
			wasOpen = true;
			searchQuery = '';
			selectedIndex = 0;
			untrack(() => {
				fetchSymbols(searchQuery);
			});
			setTimeout(() => {
				searchInputEl?.focus();
			}, 50);
		} else if (!open) {
			wasOpen = false;
		}
	});

	async function fetchSymbols(query = '') {
		loading = true;
		try {
			const res = await fetch(
				`/api/market/symbols?q=${encodeURIComponent(query)}&exchange=${marketStore.exchange}`
			);
			const data = await res.json();
			if (data.success) {
				symbolsList = data.symbols;
				selectedIndex = 0;
			}
		} catch (err) {
			console.error('Failed to search symbols:', err);
		} finally {
			loading = false;
		}
	}

	function handleSearchInput(e: Event) {
		const val = (e.target as HTMLInputElement).value;
		searchQuery = val;
		selectedIndex = 0;
		if (searchTimeout) clearTimeout(searchTimeout);
		searchTimeout = setTimeout(() => {
			fetchSymbols(val);
		}, 150);
	}

	let filteredSymbols = $derived(
		symbolsList.filter((item) => {
			if (activeFilter === 'GAINERS') return item.priceChangePercent24h > 0;
			if (activeFilter === 'LOSERS') return item.priceChangePercent24h < 0;
			return true;
		})
	);

	function selectSymbol(sym: string) {
		marketStore.setSymbol(sym);
		isOpen = false;
	}

	function handleInputKeyDown(e: KeyboardEvent) {
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			if (filteredSymbols.length > 0) {
				selectedIndex = (selectedIndex + 1) % filteredSymbols.length;
				scrollSelectedIntoView();
			}
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			if (filteredSymbols.length > 0) {
				selectedIndex = (selectedIndex - 1 + filteredSymbols.length) % filteredSymbols.length;
				scrollSelectedIntoView();
			}
		} else if (e.key === 'Enter') {
			e.preventDefault();
			if (filteredSymbols[selectedIndex]) {
				selectSymbol(filteredSymbols[selectedIndex].symbol);
			}
		}
	}

	function scrollSelectedIntoView() {
		setTimeout(() => {
			const el = document.getElementById(`symbol-item-${selectedIndex}`);
			if (el) {
				el.scrollIntoView({ block: 'nearest' });
			}
		}, 10);
	}
</script>

{#if isOpen}
	<div
		class="animate-in fade-in fixed inset-0 z-50 flex items-start justify-center bg-black/80 p-4 pt-16 backdrop-blur-sm sm:pt-20"
		onclick={(e) => {
			if (e.target === e.currentTarget) isOpen = false;
		}}
		onkeydown={(e) => {
			if (e.key === 'Escape') isOpen = false;
		}}
		role="dialog"
		tabindex="-1"
		aria-modal="true"
	>
		<div
			class="flex max-h-[82vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 text-xs text-zinc-200 shadow-2xl"
		>
			<!-- Header / Search Bar -->
			<div class="flex items-center gap-3 border-b border-zinc-800 px-4 py-3">
				<Search class="h-4 w-4 text-zinc-400" />
				<input
					bind:this={searchInputEl}
					type="text"
					value={searchQuery}
					oninput={handleSearchInput}
					onkeydown={handleInputKeyDown}
					placeholder="Search symbol (e.g. ETH, SOL, DOGE, PENGU, PEPE)..."
					class="w-full bg-transparent text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:ring-0"
				/>
				<button
					onclick={() => (isOpen = false)}
					class="rounded-md p-1 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-white"
				>
					<X class="h-4 w-4" />
				</button>
			</div>

			<!-- Filter Tabs -->
			<div
				class="flex items-center gap-2 border-b border-zinc-800/80 bg-zinc-900/40 px-4 py-2 text-[11px]"
			>
				<span class="text-[10px] font-medium text-zinc-500 uppercase">Filter:</span>
				<button
					onclick={() => (activeFilter = 'ALL')}
					class="rounded-md px-2.5 py-0.5 font-medium transition-colors {activeFilter === 'ALL'
						? 'bg-zinc-100 text-zinc-900'
						: 'text-zinc-400 hover:text-zinc-200'}"
				>
					All Linear Pairs
				</button>
				<button
					onclick={() => (activeFilter = 'GAINERS')}
					class="rounded-md px-2.5 py-0.5 font-medium transition-colors {activeFilter === 'GAINERS'
						? 'border border-emerald-500/30 bg-emerald-500/20 text-emerald-300'
						: 'text-zinc-400 hover:text-zinc-200'}"
				>
					Top Gainers
				</button>
				<button
					onclick={() => (activeFilter = 'LOSERS')}
					class="rounded-md px-2.5 py-0.5 font-medium transition-colors {activeFilter === 'LOSERS'
						? 'border border-rose-500/30 bg-rose-500/20 text-rose-300'
						: 'text-zinc-400 hover:text-zinc-200'}"
				>
					Top Losers
				</button>

				<span class="ml-auto font-mono text-[10px] text-zinc-500">
					{EXCHANGE_META[marketStore.exchange].label}
				</span>
			</div>

			<!-- Symbol List with Full-Row Click Target -->
			<div class="max-h-[420px] flex-1 divide-y divide-zinc-800/60 overflow-y-auto p-1">
				{#if loading && symbolsList.length === 0}
					<div class="py-12 text-center text-zinc-500">Loading pairs from Bybit...</div>
				{:else if filteredSymbols.length === 0}
					<div class="py-12 text-center text-zinc-500">
						No matching symbol found for "{searchQuery}".
					</div>
				{:else}
					{#each filteredSymbols as item, index (item.symbol)}
						<div
							id="symbol-item-{index}"
							role="button"
							tabindex="0"
							onmouseenter={() => (selectedIndex = index)}
							onclick={() => selectSymbol(item.symbol)}
							onkeydown={(e) => {
								if (e.key === 'Enter' || e.key === ' ') {
									e.preventDefault();
									selectSymbol(item.symbol);
								}
							}}
							class="flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2.5 transition-colors select-none active:scale-[0.99] {selectedIndex ===
							index
								? 'bg-zinc-800/90 ring-1 ring-zinc-600/80'
								: marketStore.symbol === item.symbol
									? 'border border-zinc-700/60 bg-zinc-800/60'
									: 'hover:bg-zinc-900/80 active:bg-zinc-800/60'}"
						>
							<div class="flex items-center gap-3">
								<button
									type="button"
									onclick={(e) => {
										e.stopPropagation();
										if (marketStore.watchlist.includes(item.symbol)) {
											marketStore.removeFromWatchlist(item.symbol);
										} else {
											marketStore.addToWatchlist(item.symbol);
										}
									}}
									class="cursor-pointer p-1 text-zinc-600 transition-colors hover:text-amber-400"
									title="Toggle Watchlist"
								>
									<Star
										class="h-3.5 w-3.5 {marketStore.watchlist.includes(item.symbol)
											? 'fill-amber-400 text-amber-400'
											: ''}"
									/>
								</button>
								<div class="flex flex-col text-left">
									<div class="flex items-center gap-1.5 font-mono font-bold text-zinc-100">
										<span>{item.baseCoin}</span>
										<span class="text-[10px] font-normal text-zinc-500">/USDT</span>
									</div>
									<span class="font-mono text-[10px] text-zinc-500"
										>Vol: ${(item.turnover24h / 1_000_000).toFixed(1)}M</span
									>
								</div>
							</div>

							<div class="text-right">
								<div class="font-mono font-semibold text-zinc-200">{formatPrice(item.price)}</div>
								<div
									class="flex items-center justify-end gap-1 font-mono text-[11px] font-medium {item.priceChangePercent24h >=
									0
										? 'text-emerald-400'
										: 'text-rose-400'}"
								>
									{#if item.priceChangePercent24h >= 0}
										<TrendingUp class="h-3 w-3" />
										<span>+{item.priceChangePercent24h}%</span>
									{:else}
										<TrendingDown class="h-3 w-3" />
										<span>{item.priceChangePercent24h}%</span>
									{/if}
								</div>
							</div>
						</div>
					{/each}
				{/if}
			</div>

			<!-- Footer Tip -->
			<div
				class="flex items-center justify-between border-t border-zinc-800 bg-zinc-950 px-4 py-2 font-mono text-[10px] text-zinc-500"
			>
				<span
					>Press <kbd class="rounded border border-zinc-700 bg-zinc-800 px-1 text-zinc-300">ESC</kbd
					> to close</span
				>
				<span
					>Press <kbd class="rounded border border-zinc-700 bg-zinc-800 px-1 text-zinc-300">⌘K</kbd> to
					open anytime</span
				>
			</div>
		</div>
	</div>
{/if}
