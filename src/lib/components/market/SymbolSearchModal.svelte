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
			}, 40);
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
			el?.scrollIntoView({ block: 'nearest' });
		}, 10);
	}
</script>

{#if isOpen}
	<div
		class="fixed inset-0 z-50 flex items-start justify-center bg-black/65 p-4 pt-16 sm:pt-24"
		onclick={(e) => {
			if (e.target === e.currentTarget) isOpen = false;
		}}
		onkeydown={(e) => {
			if (e.key === 'Escape') isOpen = false;
		}}
		role="dialog"
		tabindex="-1"
		aria-modal="true"
		aria-label="Cari simbol pasar"
	>
		<div
			class="flex max-h-[80vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-white/[0.12] bg-[#1c1c1e] text-[#f5f5f7] shadow-2xl"
		>
			<div class="flex items-center gap-3 border-b border-white/[0.08] px-4 py-3.5">
				<Search class="h-4.5 w-4.5 text-[#8e8e93]" aria-hidden="true" />
				<input
					bind:this={searchInputEl}
					type="text"
					value={searchQuery}
					oninput={handleSearchInput}
					onkeydown={handleInputKeyDown}
					placeholder="Cari pair (BTC, ETH, SOL, DOGE)..."
					aria-label="Cari simbol pair"
					class="w-full border-0 bg-transparent p-0 text-[15px] text-white placeholder-[#8e8e93] outline-none focus:ring-0"
				/>
				<button
					type="button"
					onclick={() => (isOpen = false)}
					class="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.08] text-[#98989d] transition-colors hover:bg-white/[0.14] hover:text-white focus-visible:ring-2 focus-visible:ring-[#30d158] focus-visible:outline-none"
					aria-label="Tutup pencarian"
				>
					<X class="h-4 w-4" aria-hidden="true" />
				</button>
			</div>

			<div class="flex items-center justify-between border-b border-white/[0.08] px-4 py-2.5">
				<div class="inline-flex rounded-lg bg-[#2c2c2e] p-0.5 text-[12px]">
					<button
						type="button"
						onclick={() => (activeFilter = 'ALL')}
						class="rounded-md px-3 py-1 font-medium transition-colors {activeFilter === 'ALL'
							? 'bg-[#48484a] text-white'
							: 'text-[#98989d] hover:text-white'}"
					>
						Semua
					</button>
					<button
						type="button"
						onclick={() => (activeFilter = 'GAINERS')}
						class="rounded-md px-3 py-1 font-medium transition-colors {activeFilter === 'GAINERS'
							? 'bg-[#30d158]/20 text-[#30d158]'
							: 'text-[#98989d] hover:text-white'}"
					>
						Naik
					</button>
					<button
						type="button"
						onclick={() => (activeFilter = 'LOSERS')}
						class="rounded-md px-3 py-1 font-medium transition-colors {activeFilter === 'LOSERS'
							? 'bg-[#ff453a]/20 text-[#ff453a]'
							: 'text-[#98989d] hover:text-white'}"
					>
						Turun
					</button>
				</div>

				<span class="text-[11px] font-medium text-[#8e8e93]">
					{EXCHANGE_META[marketStore.exchange].label}
				</span>
			</div>

			<div class="max-h-[420px] flex-1 overflow-y-auto p-1.5">
				{#if loading && symbolsList.length === 0}
					<div class="py-12 text-center text-[13px] text-[#8e8e93]">Memuat daftar pair...</div>
				{:else if filteredSymbols.length === 0}
					<div class="py-12 text-center text-[13px] text-[#8e8e93]">
						Tidak ada pair cocok untuk "{searchQuery}".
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
							class="flex w-full items-center justify-between rounded-xl px-3 py-2.5 transition-colors select-none {selectedIndex ===
							index
								? 'bg-[#30d158]/16 ring-1 ring-[#30d158]/55'
								: marketStore.symbol === item.symbol
									? 'bg-[#2c2c2e]'
									: 'hover:bg-white/[0.05]'}"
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
									class="rounded p-1 text-[#8e8e93] transition-colors hover:text-[#ffd60a]"
									aria-label="Toggle watchlist {item.symbol}"
								>
									<Star
										class="h-3.5 w-3.5 {marketStore.watchlist.includes(item.symbol)
											? 'fill-[#ffd60a] text-[#ffd60a]'
											: ''}"
										aria-hidden="true"
									/>
								</button>
								<div class="flex flex-col text-left">
									<div class="flex items-baseline gap-1">
										<span class="text-[14px] font-semibold text-white">{item.baseCoin}</span>
										<span class="text-[11px] text-[#8e8e93]">/USDT</span>
									</div>
									<span class="text-[11px] text-[#8e8e93] tabular-nums">
										Vol ${(item.turnover24h / 1_000_000).toFixed(1)}M
									</span>
								</div>
							</div>

							<div class="text-right tabular-nums">
								<div class="text-[14px] font-semibold text-white">
									${formatPrice(item.price)}
								</div>
								<div
									class="flex items-center justify-end gap-1 text-[12px] font-medium {item.priceChangePercent24h >=
									0
										? 'text-[#30d158]'
										: 'text-[#ff453a]'}"
								>
									{#if item.priceChangePercent24h >= 0}
										<TrendingUp class="h-3 w-3" aria-hidden="true" />
										<span>+{item.priceChangePercent24h}%</span>
									{:else}
										<TrendingDown class="h-3 w-3" aria-hidden="true" />
										<span>{item.priceChangePercent24h}%</span>
									{/if}
								</div>
							</div>
						</div>
					{/each}
				{/if}
			</div>

			<div
				class="flex items-center justify-between border-t border-white/[0.08] px-4 py-2 text-[11px] text-[#8e8e93]"
			>
				<span
					>Tekan <kbd
						class="rounded bg-[#2c2c2e] px-1.5 py-0.5 font-mono text-[10px] text-[#d1d1d6]">Esc</kbd
					> untuk tutup</span
				>
				<span
					><kbd class="rounded bg-[#2c2c2e] px-1.5 py-0.5 font-mono text-[10px] text-[#d1d1d6]"
						>⌘K</kbd
					> buka kapan saja</span
				>
			</div>
		</div>
	</div>
{/if}
