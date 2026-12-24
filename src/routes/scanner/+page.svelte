<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { marketStore } from '$lib/stores/market.svelte';
	import { EXCHANGE_META, isGoldSymbol, type Timeframe } from '$lib/types/market';
	import { formatPrice } from '$lib/utils';
	import {
		Search,
		RefreshCw,
		Star,
		TrendingUp,
		TrendingDown,
		RadioTower,
		ArrowUpDown,
		ChevronRight,
		Flame,
		ShieldAlert
	} from 'lucide-svelte';

	type ScannerCoin = {
		symbol: string;
		baseCoin: string;
		price: number;
		priceChangePercent24h: number;
		turnover24h: number;
		volume24h: number;
		fundingRate: number;
		openInterest: number;
		rsi: number | null;
		structure: {
			bias: 'BULLISH' | 'BEARISH' | 'RANGING';
			label: string;
		};
		regime: string;
		signal: {
			direction: 'LONG' | 'SHORT' | 'WAIT';
			score: number;
			probability: number;
			expectancy: number;
			riskReward: number;
			entry: number;
			stopLoss: number;
			takeProfit: number;
			strategy: string;
		};
	};

	let coins = $state<ScannerCoin[]>([]);
	let loading = $state(false);
	let error = $state<string | null>(null);

	// Filters
	let selectedTf = $state<Timeframe>('1h');
	let directionFilter = $state<'ALL' | 'LONG' | 'SHORT' | 'HIGH_SCORE'>('ALL');
	let searchQuery = $state('');
	let sortBy = $state<'score' | 'turnover' | 'change' | 'rsi'>('score');
	let sortDesc = $state(true);
	let autoRefresh = $state(true);

	let refreshTimer: ReturnType<typeof setInterval> | null = null;
	let fetchController: AbortController | null = null;

	onMount(() => {
		fetchScannerData();

		// Auto refresh every 30 seconds
		refreshTimer = setInterval(() => {
			if (autoRefresh) {
				fetchScannerData(true);
			}
		}, 30000);
	});

	onDestroy(() => {
		if (refreshTimer) clearInterval(refreshTimer);
		fetchController?.abort();
	});

	async function fetchScannerData(silent = false) {
		fetchController?.abort();
		const controller = new AbortController();
		fetchController = controller;
		if (!silent) loading = true;
		error = null;
		try {
			const res = await fetch(
				`/api/scanner?timeframe=${selectedTf}&limit=35&exchange=${marketStore.exchange}`,
				{ signal: controller.signal }
			);
			const data = await res.json();
			if (controller.signal.aborted) return;
			if (data.success && Array.isArray(data.coins)) {
				coins = data.coins;
			} else {
				throw new Error(data.error || 'Failed to load scanner data');
			}
		} catch (err: unknown) {
			if (err instanceof DOMException && err.name === 'AbortError') return;
			console.error('[Scanner Error]:', err);
			error = err instanceof Error ? err.message : 'Error fetching scanner data';
		} finally {
			if (!controller.signal.aborted) {
				loading = false;
			}
		}
	}

	function handleTimeframeChange(tf: Timeframe) {
		selectedTf = tf;
		fetchScannerData();
	}

	function handleSelectCoin(sym: string) {
		marketStore.setSymbol(sym, selectedTf);
		goto(resolve(isGoldSymbol(sym) ? '/gold' : '/chart'));
	}

	// Computed statistics
	let activeLongs = $derived(coins.filter((c) => c.signal.direction === 'LONG').length);
	let activeShorts = $derived(coins.filter((c) => c.signal.direction === 'SHORT').length);
	let avgScore = $derived(
		coins.length > 0
			? Math.round(coins.reduce((acc, c) => acc + c.signal.score, 0) / coins.length)
			: 0
	);

	// Filtered and Sorted Coins
	let processedCoins = $derived(
		coins
			.filter((c) => {
				// Search filter
				if (searchQuery.trim()) {
					const q = searchQuery.trim().toUpperCase();
					if (!c.symbol.includes(q) && !c.baseCoin.includes(q)) return false;
				}

				// Direction filter
				if (directionFilter === 'LONG') return c.signal.direction === 'LONG';
				if (directionFilter === 'SHORT') return c.signal.direction === 'SHORT';
				if (directionFilter === 'HIGH_SCORE') return c.signal.score >= 75;

				return true;
			})
			.sort((a, b) => {
				let valA = 0;
				let valB = 0;
				if (sortBy === 'score') {
					valA = a.signal.score;
					valB = b.signal.score;
				} else if (sortBy === 'turnover') {
					valA = a.turnover24h;
					valB = b.turnover24h;
				} else if (sortBy === 'change') {
					valA = a.priceChangePercent24h;
					valB = b.priceChangePercent24h;
				} else if (sortBy === 'rsi') {
					valA = a.rsi ?? 50;
					valB = b.rsi ?? 50;
				}
				return sortDesc ? valB - valA : valA - valB;
			})
	);

	function toggleSort(type: typeof sortBy) {
		if (sortBy === type) {
			sortDesc = !sortDesc;
		} else {
			sortBy = type;
			sortDesc = true;
		}
	}
</script>

<svelte:head>
	<title>Market Scanner · SANDX Terminal</title>
</svelte:head>

<div class="mx-auto flex max-w-[1920px] flex-col gap-3.5 pb-10">
	<!-- Top Header & Summary Stats -->
	<div
		class="flex flex-col justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-3.5 sm:p-4 md:flex-row md:items-center"
	>
		<div>
			<div class="flex items-center gap-2">
				<RadioTower class="h-5 w-5 text-zinc-300" />
				<h1 class="font-mono text-base font-bold tracking-tight text-zinc-100 sm:text-lg">
					MARKET SCANNER
				</h1>
				<span
					class="rounded border border-sky-500/30 bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-400"
				>
					{EXCHANGE_META[marketStore.exchange].label}
				</span>
			</div>
			<p class="mt-1 text-xs text-zinc-400">
				Real-time quantitative screening across top volume pairs with multi-factor confluence
				scoring.
			</p>
		</div>

		<!-- Summary Stats Badges -->
		<div class="flex flex-wrap items-center gap-2 font-mono text-xs sm:gap-3">
			<div
				class="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-1.5"
			>
				<span class="text-[11px] text-zinc-400 uppercase">Scanned:</span>
				<span class="font-bold text-zinc-100">{coins.length} Pairs</span>
			</div>

			<div
				class="flex items-center gap-2 rounded-lg border border-emerald-900/50 bg-emerald-950/40 px-3 py-1.5 text-emerald-400"
			>
				<TrendingUp class="h-3.5 w-3.5" />
				<span class="font-semibold">{activeLongs} Longs</span>
			</div>

			<div
				class="flex items-center gap-2 rounded-lg border border-rose-900/50 bg-rose-950/40 px-3 py-1.5 text-rose-400"
			>
				<TrendingDown class="h-3.5 w-3.5" />
				<span class="font-semibold">{activeShorts} Shorts</span>
			</div>

			<div
				class="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-1.5 text-zinc-300"
			>
				<span class="text-[10px] text-zinc-500 uppercase">Avg Score:</span>
				<span class="font-bold text-amber-400">{avgScore}/100</span>
			</div>
		</div>
	</div>

	<!-- Controls & Filters Strip -->
	<div
		class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-3 text-xs sm:px-4"
	>
		<!-- Left: Timeframe & Direction Filters -->
		<div class="flex flex-wrap items-center gap-2 sm:gap-3">
			<!-- Timeframe Switcher -->
			<div class="flex items-center gap-1 font-mono">
				<span class="mr-1 hidden text-[10px] font-semibold text-zinc-400 uppercase sm:inline"
					>Timeframe:</span
				>
				{#each ['15m', '1h', '4h', '1d'] as const as tf (tf)}
					<button
						onclick={() => handleTimeframeChange(tf)}
						disabled={loading}
						class="min-w-[34px] rounded-md px-2.5 py-1 font-mono text-[11px] font-medium transition-colors {selectedTf ===
						tf
							? 'bg-zinc-100 font-bold text-zinc-950 shadow-xs'
							: 'border border-zinc-700/50 bg-zinc-800/70 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'} cursor-pointer disabled:opacity-50"
					>
						{tf.toUpperCase()}
					</button>
				{/each}
			</div>

			<div class="hidden h-4 w-[1px] bg-zinc-800 sm:block"></div>

			<!-- Direction Filter Pills -->
			<div class="flex items-center gap-1 font-mono text-[11px]">
				<button
					onclick={() => (directionFilter = 'ALL')}
					class="rounded-md px-2.5 py-1 transition-colors {directionFilter === 'ALL'
						? 'border border-zinc-700 bg-zinc-800 text-zinc-100'
						: 'text-zinc-400 hover:bg-zinc-850 hover:text-zinc-200'}"
				>
					ALL ({coins.length})
				</button>
				<button
					onclick={() => (directionFilter = 'LONG')}
					class="flex items-center gap-1 rounded-md px-2.5 py-1 transition-colors {directionFilter ===
					'LONG'
						? 'border border-emerald-800/80 bg-emerald-950/80 font-semibold text-emerald-300'
						: 'text-zinc-400 hover:bg-zinc-850 hover:text-emerald-400'}"
				>
					LONG ({activeLongs})
				</button>
				<button
					onclick={() => (directionFilter = 'SHORT')}
					class="flex items-center gap-1 rounded-md px-2.5 py-1 transition-colors {directionFilter ===
					'SHORT'
						? 'border border-rose-800/80 bg-rose-950/80 font-semibold text-rose-300'
						: 'text-zinc-400 hover:bg-zinc-850 hover:text-rose-400'}"
				>
					SHORT ({activeShorts})
				</button>
				<button
					onclick={() => (directionFilter = 'HIGH_SCORE')}
					class="flex items-center gap-1 rounded-md px-2.5 py-1 transition-colors {directionFilter ===
					'HIGH_SCORE'
						? 'border border-amber-800/80 bg-amber-950/80 font-semibold text-amber-300'
						: 'text-zinc-400 hover:bg-zinc-850 hover:text-amber-400'}"
				>
					<Flame class="h-3 w-3 text-amber-400" />
					SCORE &ge; 75
				</button>
			</div>
		</div>

		<!-- Right: Search Bar & Refresh -->
		<div class="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-end sm:gap-3">
			<!-- Instant Search Input -->
			<div class="relative w-full sm:w-48">
				<Search class="absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
				<input
					type="text"
					bind:value={searchQuery}
					placeholder="Search coin..."
					class="w-full rounded-lg border border-zinc-800 bg-zinc-950/60 py-1.5 pr-3 pl-8 text-xs text-zinc-100 placeholder-zinc-500 focus:border-zinc-700 focus:outline-none"
				/>
			</div>

			<!-- Refresh Button -->
			<button
				onclick={() => fetchScannerData()}
				disabled={loading}
				class="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-1.5 text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-50"
				title="Refresh scanner results"
			>
				<RefreshCw class="h-3.5 w-3.5 {loading ? 'animate-spin text-sky-400' : ''}" />
				<span class="hidden font-mono text-[11px] md:inline">Refresh</span>
			</button>
		</div>
	</div>

	<!-- Scanner Table -->
	<div class="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/40">
		<table class="w-full text-left text-xs text-zinc-200">
			<!-- Table Header -->
			<thead
				class="border-b border-zinc-800 bg-zinc-950/70 font-mono text-[10px] tracking-wider text-zinc-400 uppercase"
			>
				<tr>
					<th class="w-10 px-3 py-3 text-center">⭐</th>
					<th class="px-3 py-3">Pair / Symbol</th>
					<th
						class="cursor-pointer px-3 py-3 hover:text-zinc-200"
						onclick={() => toggleSort('turnover')}
					>
						<div class="flex items-center gap-1">
							<span>24H Volume</span>
							<ArrowUpDown class="h-2.5 w-2.5 text-zinc-500" />
						</div>
					</th>
					<th
						class="cursor-pointer px-3 py-3 hover:text-zinc-200"
						onclick={() => toggleSort('change')}
					>
						<div class="flex items-center gap-1">
							<span>Price (24h %)</span>
							<ArrowUpDown class="h-2.5 w-2.5 text-zinc-500" />
						</div>
					</th>
					<th
						class="cursor-pointer px-3 py-3 hover:text-zinc-200"
						onclick={() => toggleSort('rsi')}
					>
						<div class="flex items-center gap-1">
							<span>RSI (14)</span>
							<ArrowUpDown class="h-2.5 w-2.5 text-zinc-500" />
						</div>
					</th>
					<th class="hidden px-3 py-3 md:table-cell">Market Structure</th>
					<th class="px-3 py-3 text-center">Signal Setup</th>
					<th
						class="cursor-pointer px-3 py-3 text-center hover:text-zinc-200"
						onclick={() => toggleSort('score')}
					>
						<div class="flex items-center justify-center gap-1">
							<span>Confluence</span>
							<ArrowUpDown class="h-2.5 w-2.5 text-zinc-500" />
						</div>
					</th>
					<th class="hidden px-3 py-3 lg:table-cell">Target Expectancy</th>
					<th class="px-3 py-3 text-right">Action</th>
				</tr>
			</thead>

			<!-- Table Body -->
			<tbody class="divide-y divide-zinc-800/60 font-mono text-[11px]">
				{#if loading && coins.length === 0}
					<tr>
						<td colspan="10" class="py-16 text-center text-zinc-500">
							<div class="flex flex-col items-center justify-center gap-2">
								<RefreshCw class="h-6 w-6 animate-spin text-zinc-400" />
								<span>Scanning Bybit Linear Perps & Calculating Quantitative Confluence...</span>
							</div>
						</td>
					</tr>
				{:else if error}
					<tr>
						<td colspan="10" class="py-12 text-center text-rose-400">
							<div class="flex items-center justify-center gap-1.5">
								<ShieldAlert class="h-4 w-4" />
								<span>{error}</span>
							</div>
						</td>
					</tr>
				{:else if processedCoins.length === 0}
					<tr>
						<td colspan="10" class="py-12 text-center text-zinc-500">
							No coins matching current filter criteria.
						</td>
					</tr>
				{:else}
					{#each processedCoins as coin (coin.symbol)}
						{@const isWatchlist = marketStore.watchlist.includes(coin.symbol)}
						<tr
							onclick={() => handleSelectCoin(coin.symbol)}
							class="group cursor-pointer transition-colors hover:bg-zinc-800/50"
						>
							<!-- Watchlist Star -->
							<td class="px-3 py-3 text-center" onclick={(e) => e.stopPropagation()}>
								<button
									onclick={() => {
										if (isWatchlist) marketStore.removeFromWatchlist(coin.symbol);
										else marketStore.addToWatchlist(coin.symbol);
									}}
									class="cursor-pointer p-1 text-zinc-600 transition-colors hover:text-amber-400"
								>
									<Star class="h-3.5 w-3.5 {isWatchlist ? 'fill-amber-400 text-amber-400' : ''}" />
								</button>
							</td>

							<!-- Symbol & BaseCoin -->
							<td class="px-3 py-3 font-semibold text-zinc-100">
								<div class="flex items-center gap-1.5">
									<span class="text-xs font-bold text-zinc-100">{coin.baseCoin}</span>
									<span class="text-[9px] font-normal text-zinc-500">/USDT</span>
								</div>
								<span class="text-[9px] font-normal text-zinc-500">
									{EXCHANGE_META[marketStore.exchange].label}
								</span>
							</td>

							<!-- 24H Turnover / Volume -->
							<td class="px-3 py-3 text-zinc-300">
								<div>${(coin.turnover24h / 1_000_000).toFixed(1)}M</div>
								<div class="text-[9px] text-zinc-500">OI: {coin.openInterest.toLocaleString()}</div>
							</td>

							<!-- Price & 24h Change -->
							<td class="px-3 py-3">
								<div class="font-bold text-zinc-100">${formatPrice(coin.price)}</div>
								<div
									class="flex items-center gap-1 text-[10px] {coin.priceChangePercent24h >= 0
										? 'text-emerald-400'
										: 'text-rose-400'}"
								>
									{#if coin.priceChangePercent24h >= 0}
										<TrendingUp class="h-3 w-3" />
										<span>+{coin.priceChangePercent24h.toFixed(2)}%</span>
									{:else}
										<TrendingDown class="h-3 w-3" />
										<span>{coin.priceChangePercent24h.toFixed(2)}%</span>
									{/if}
								</div>
							</td>

							<!-- RSI (14) -->
							<td class="px-3 py-3">
								{#if coin.rsi !== null}
									<div class="flex items-center gap-1.5">
										<span
											class="font-semibold {coin.rsi > 70
												? 'text-rose-400'
												: coin.rsi < 30
													? 'text-emerald-400'
													: 'text-indigo-300'}"
										>
											{coin.rsi}
										</span>
										<span
											class="rounded px-1 text-[8px] uppercase {coin.rsi > 70
												? 'border border-rose-800/60 bg-rose-950/80 text-rose-400'
												: coin.rsi < 30
													? 'border border-emerald-800/60 bg-emerald-950/80 text-emerald-400'
													: 'text-zinc-500'}"
										>
											{coin.rsi > 70 ? 'OB' : coin.rsi < 30 ? 'OS' : 'MID'}
										</span>
									</div>
								{:else}
									<span class="text-zinc-600">---</span>
								{/if}
							</td>

							<!-- Market Structure -->
							<td class="hidden px-3 py-3 md:table-cell">
								<div class="flex items-center gap-1.5">
									<span
										class="inline-block h-1.5 w-1.5 rounded-full {coin.structure.bias === 'BULLISH'
											? 'bg-emerald-400'
											: coin.structure.bias === 'BEARISH'
												? 'bg-rose-400'
												: 'bg-amber-400'}"
									></span>
									<span
										class="font-medium {coin.structure.bias === 'BULLISH'
											? 'text-emerald-400'
											: coin.structure.bias === 'BEARISH'
												? 'text-rose-400'
												: 'text-amber-400'}"
									>
										{coin.structure.label}
									</span>
								</div>
							</td>

							<!-- Signal Direction Badge -->
							<td class="px-3 py-3 text-center">
								<span
									class="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wide {coin
										.signal.direction === 'LONG'
										? 'border border-emerald-500/40 bg-emerald-500/20 text-emerald-400 shadow-xs shadow-emerald-950'
										: coin.signal.direction === 'SHORT'
											? 'border border-rose-500/40 bg-rose-500/20 text-rose-400 shadow-xs shadow-rose-950'
											: 'border border-zinc-700/50 bg-zinc-800/80 text-zinc-400'}"
								>
									{coin.signal.direction}
								</span>
							</td>

							<!-- Confluence Score -->
							<td class="px-3 py-3 text-center">
								<div class="flex flex-col items-center gap-1">
									<span
										class="text-xs font-bold {coin.signal.score >= 75
											? 'text-emerald-400'
											: coin.signal.score >= 60
												? 'text-amber-400'
												: 'text-zinc-400'}"
									>
										{coin.signal.score}
									</span>
									<div class="h-1 w-14 overflow-hidden rounded-full bg-zinc-800">
										<div
											class="h-full rounded-full transition-all {coin.signal.score >= 75
												? 'bg-emerald-500'
												: coin.signal.score >= 60
													? 'bg-amber-500'
													: 'bg-zinc-600'}"
											style="width: {coin.signal.score}%"
										></div>
									</div>
								</div>
							</td>

							<!-- Target Expectancy -->
							<td class="hidden px-3 py-3 text-zinc-300 lg:table-cell">
								{#if coin.signal.direction === 'LONG' || coin.signal.direction === 'SHORT'}
									<div class="flex items-center gap-1.5 text-zinc-200">
										<span class="font-semibold text-emerald-400">{coin.signal.riskReward}R</span>
										<span class="text-zinc-500">|</span>
										<span class="text-[10px] text-zinc-400">{coin.signal.probability}% Win</span>
									</div>
									<div class="max-w-[130px] truncate text-[9px] text-zinc-500">
										{coin.signal.strategy}
									</div>
								{:else}
									<span class="text-[10px] text-zinc-600">No Active Target</span>
								{/if}
							</td>

							<!-- Action -->
							<td class="px-3 py-3 text-right">
								<span
									class="inline-flex items-center gap-1 text-[10px] text-zinc-400 transition-all group-hover:translate-x-0.5 group-hover:text-zinc-100"
								>
									Trade
									<ChevronRight class="h-3 w-3" />
								</span>
							</td>
						</tr>
					{/each}
				{/if}
			</tbody>
		</table>
	</div>
</div>
