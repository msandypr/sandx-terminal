<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { marketStore } from '$lib/stores/market.svelte';
	import {
		EXCHANGE_META,
		VALID_EXCHANGES,
		isGoldSymbol,
		type ExchangeId,
		type Timeframe
	} from '$lib/types/market';
	import { formatPrice } from '$lib/utils';
	import {
		Search,
		RefreshCw,
		Star,
		ArrowUpDown,
		ChevronRight,
		ShieldAlert,
		ArrowRightLeft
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
		rvol: number | null;
		ictZone: 'PREMIUM' | 'EQ' | 'DISCOUNT' | null;
		sfpType: string;
		divergenceType: string;
		structure: {
			bias: 'BULLISH' | 'BEARISH' | 'RANGING';
			label: string;
		};
		regime: string;
		signal: {
			direction: 'LONG' | 'SHORT' | 'WAIT' | 'NO_TRADE';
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

	type FilterMode =
		| 'ALL'
		| 'LONG'
		| 'SHORT'
		| 'HIGH_SCORE'
		| 'WATCHLIST'
		| 'DISCOUNT'
		| 'PREMIUM'
		| 'SFP_DIV'
		| 'HIGH_RVOL';

	type SortKey = 'score' | 'turnover' | 'change' | 'rsi' | 'rvol';

	let coins = $state<ScannerCoin[]>([]);
	let loading = $state(false);
	let error = $state<string | null>(null);
	let hasDerivatives = $state(false);
	let activeExchange = $state<ExchangeId>(marketStore.exchange);
	let fallbackFrom = $state<ExchangeId | null>(null);
	let updatedAt = $state<number | null>(null);

	let selectedExchange = $state<ExchangeId>(marketStore.exchange);
	let selectedTf = $state<Timeframe>('1h');
	let filterMode = $state<FilterMode>('ALL');
	let searchQuery = $state('');
	let sortBy = $state<SortKey>('score');
	let sortDesc = $state(true);
	let autoRefresh = $state(true);

	let refreshTimer: ReturnType<typeof setInterval> | null = null;
	let fetchController: AbortController | null = null;

	const filterOptions: { id: FilterMode; label: string }[] = [
		{ id: 'ALL', label: 'Semua' },
		{ id: 'LONG', label: 'Long' },
		{ id: 'SHORT', label: 'Short' },
		{ id: 'HIGH_SCORE', label: 'Skor ≥ 70' },
		{ id: 'WATCHLIST', label: 'Watchlist' },
		{ id: 'DISCOUNT', label: 'Discount' },
		{ id: 'PREMIUM', label: 'Premium' },
		{ id: 'SFP_DIV', label: 'SFP / Div' },
		{ id: 'HIGH_RVOL', label: 'RVol ≥ 1.2x' }
	];

	onMount(() => {
		fetchScannerData();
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
				`/api/scanner?timeframe=${selectedTf}&limit=35&exchange=${selectedExchange}`,
				{ signal: controller.signal }
			);
			const data = await res.json();
			if (controller.signal.aborted) return;
			if (data.success && Array.isArray(data.coins)) {
				coins = data.coins;
				hasDerivatives = Boolean(data.hasDerivatives);
				activeExchange = data.exchange ?? selectedExchange;
				fallbackFrom = data.fallbackFrom ?? null;
				updatedAt = typeof data.updatedAt === 'number' ? data.updatedAt : Date.now();
			} else {
				throw new Error(data.error || 'Gagal memuat data scanner');
			}
		} catch (err: unknown) {
			if (err instanceof DOMException && err.name === 'AbortError') return;
			error = err instanceof Error ? err.message : 'Gagal mengambil data scanner';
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

	function handleExchangeChange() {
		fetchScannerData();
	}

	function handleSelectCoin(sym: string) {
		marketStore.setSymbol(sym, selectedTf, activeExchange);
		goto(resolve(isGoldSymbol(sym) ? '/gold' : '/chart'));
	}

	function toggleWatchlist(sym: string) {
		if (marketStore.watchlist.includes(sym)) {
			marketStore.removeFromWatchlist(sym);
		} else {
			marketStore.addToWatchlist(sym);
		}
	}

	function toggleSort(key: SortKey) {
		if (sortBy === key) {
			sortDesc = !sortDesc;
		} else {
			sortBy = key;
			sortDesc = true;
		}
	}

	function formatUpdatedAt(ts: number | null): string {
		if (!ts) return 'Belum diperbarui';
		return new Date(ts).toLocaleTimeString('id-ID', {
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit'
		});
	}

	function formatTurnover(val: number): string {
		if (val >= 1_000_000_000) return `$${(val / 1_000_000_000).toFixed(2)}B`;
		if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(1)}M`;
		if (val >= 1_000) return `$${(val / 1_000).toFixed(0)}K`;
		return `$${val.toFixed(0)}`;
	}

	function directionLabel(dir: ScannerCoin['signal']['direction']): string {
		if (dir === 'NO_TRADE') return 'No trade';
		if (dir === 'WAIT') return 'Wait';
		return dir === 'LONG' ? 'Long' : 'Short';
	}

	function directionBadgeClass(dir: ScannerCoin['signal']['direction']): string {
		if (dir === 'LONG') return 'bg-[#30d158]/15 text-[#30d158]';
		if (dir === 'SHORT') return 'bg-[#ff453a]/15 text-[#ff453a]';
		if (dir === 'NO_TRADE') return 'bg-[#ffd60a]/12 text-[#ffd60a]';
		return 'bg-[#2c2c2e] text-[#98989d]';
	}

	function biasLabel(bias: ScannerCoin['structure']['bias']): string {
		if (bias === 'BULLISH') return 'Naik';
		if (bias === 'BEARISH') return 'Turun';
		return 'Datar';
	}

	function ictLabel(zone: ScannerCoin['ictZone']): string {
		if (zone === 'DISCOUNT') return 'Discount';
		if (zone === 'PREMIUM') return 'Premium';
		if (zone === 'EQ') return 'EQ';
		return '-';
	}

	function ictBadgeClass(zone: ScannerCoin['ictZone']): string {
		if (zone === 'DISCOUNT') return 'bg-[#30d158]/15 text-[#30d158]';
		if (zone === 'PREMIUM') return 'bg-[#ff453a]/15 text-[#ff453a]';
		if (zone === 'EQ') return 'bg-[#ffd60a]/12 text-[#ffd60a]';
		return 'text-[#8e8e93]';
	}

	function setupTag(coin: ScannerCoin): string | null {
		const tags: string[] = [];
		if (coin.sfpType !== 'NONE') {
			tags.push(coin.sfpType.includes('BULL') ? 'SFP+' : 'SFP-');
		}
		if (coin.divergenceType !== 'NONE') {
			tags.push(coin.divergenceType.includes('BULL') ? 'Div+' : 'Div-');
		}
		return tags.length > 0 ? tags.join(' · ') : null;
	}

	let activeLongs = $derived(coins.filter((c) => c.signal.direction === 'LONG').length);
	let activeShorts = $derived(coins.filter((c) => c.signal.direction === 'SHORT').length);
	let waitCount = $derived(coins.filter((c) => c.signal.direction === 'WAIT').length);
	let avgScore = $derived(
		coins.length > 0
			? Math.round(coins.reduce((acc, c) => acc + c.signal.score, 0) / coins.length)
			: 0
	);

	let processedCoins = $derived(
		coins
			.filter((c) => {
				if (searchQuery.trim()) {
					const q = searchQuery.trim().toUpperCase();
					if (!c.symbol.includes(q) && !c.baseCoin.includes(q)) return false;
				}
				if (filterMode === 'LONG') return c.signal.direction === 'LONG';
				if (filterMode === 'SHORT') return c.signal.direction === 'SHORT';
				if (filterMode === 'HIGH_SCORE') return c.signal.score >= 70;
				if (filterMode === 'WATCHLIST') return marketStore.watchlist.includes(c.symbol);
				if (filterMode === 'DISCOUNT') return c.ictZone === 'DISCOUNT';
				if (filterMode === 'PREMIUM') return c.ictZone === 'PREMIUM';
				if (filterMode === 'SFP_DIV') {
					return c.sfpType !== 'NONE' || c.divergenceType !== 'NONE';
				}
				if (filterMode === 'HIGH_RVOL') return (c.rvol ?? 0) >= 1.2;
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
				} else if (sortBy === 'rvol') {
					valA = a.rvol ?? 0;
					valB = b.rvol ?? 0;
				}
				return sortDesc ? valB - valA : valA - valB;
			})
	);
</script>

<svelte:head>
	<title>Market Scanner · SANDX Terminal</title>
</svelte:head>

<div class="mx-auto flex max-w-7xl flex-col gap-4 pb-10">
	<!-- Calm Page Header -->
	<div class="flex flex-wrap items-end justify-between gap-3 px-1 pt-1">
		<div>
			<div class="flex flex-wrap items-center gap-2">
				<h1 class="text-[24px] font-bold tracking-tight text-white">Market Scanner</h1>
				<span
					class="rounded-full bg-[#1c1c1e] px-2.5 py-0.5 text-[12px] font-medium text-[#d1d1d6]"
				>
					{EXCHANGE_META[activeExchange].label}
				</span>
				{#if fallbackFrom}
					<span
						class="inline-flex items-center gap-1 rounded-full bg-[#ffd60a]/12 px-2.5 py-0.5 text-[11px] font-medium text-[#ffd60a]"
					>
						<ArrowRightLeft class="h-3 w-3" aria-hidden="true" />
						Fallback dari {EXCHANGE_META[fallbackFrom].label}
					</span>
				{/if}
			</div>
			<p class="mt-0.5 text-[13px] text-[#8e8e93]">
				Penyaringan pair volume tertinggi dengan konteks EMA 200, HTF 4x, dan zona ICT.
			</p>
		</div>

		<div class="flex items-center gap-2 text-[12px] text-[#8e8e93] tabular-nums">
			<span>Diperbarui {formatUpdatedAt(updatedAt)}</span>
			<button
				type="button"
				onclick={() => (autoRefresh = !autoRefresh)}
				class="cursor-pointer rounded-full px-3 py-1 text-[12px] font-medium transition-colors {autoRefresh
					? 'bg-[#30d158]/15 text-[#30d158]'
					: 'bg-[#1c1c1e] text-[#8e8e93] hover:text-white'}"
			>
				Auto 30d {autoRefresh ? 'aktif' : 'mati'}
			</button>
		</div>
	</div>

	<!-- Summary Row -->
	<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
		<div class="rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] px-4 py-3.5">
			<div class="text-[12px] text-[#8e8e93]">Pair dipindai</div>
			<div class="mt-1 text-[22px] font-semibold text-white tabular-nums">{coins.length}</div>
			<div class="mt-0.5 text-[11px] text-[#8e8e93] tabular-nums">
				{processedCoins.length} ditampilkan
			</div>
		</div>
		<div class="rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] px-4 py-3.5">
			<div class="text-[12px] text-[#8e8e93]">Sinyal Long</div>
			<div class="mt-1 text-[22px] font-semibold text-[#30d158] tabular-nums">{activeLongs}</div>
			<div class="mt-0.5 text-[11px] text-[#8e8e93]">Siap diuji pada chart</div>
		</div>
		<div class="rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] px-4 py-3.5">
			<div class="text-[12px] text-[#8e8e93]">Sinyal Short</div>
			<div class="mt-1 text-[22px] font-semibold text-[#ff453a] tabular-nums">{activeShorts}</div>
			<div class="mt-0.5 text-[11px] text-[#8e8e93] tabular-nums">{waitCount} menunggu</div>
		</div>
		<div class="rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] px-4 py-3.5">
			<div class="text-[12px] text-[#8e8e93]">Rata-rata skor</div>
			<div class="mt-1 text-[22px] font-semibold text-[#ffd60a] tabular-nums">{avgScore}/100</div>
			<div class="mt-0.5 text-[11px] text-[#8e8e93]">Confluence TF {selectedTf.toUpperCase()}</div>
		</div>
	</div>

	<!-- Controls Card -->
	<div class="flex flex-col gap-3 rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-4">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div class="flex flex-wrap items-center gap-2.5">
				<select
					aria-label="Pilih exchange scanner"
					bind:value={selectedExchange}
					onchange={handleExchangeChange}
					disabled={loading}
					class="cursor-pointer rounded-xl bg-[#141416] py-2 pr-8 pl-3 text-[13px] font-medium text-[#f5f5f7] focus:ring-2 focus:ring-[#30d158] focus:outline-none disabled:opacity-50"
				>
					{#each VALID_EXCHANGES as ex (ex)}
						<option value={ex}>{EXCHANGE_META[ex].label}</option>
					{/each}
				</select>

				<div class="flex items-center gap-1 rounded-xl bg-[#141416] p-1">
					{#each ['15m', '1h', '4h', '1d'] as const as tf (tf)}
						<button
							type="button"
							onclick={() => handleTimeframeChange(tf)}
							disabled={loading}
							class="min-w-[38px] cursor-pointer rounded-lg px-2.5 py-1 text-[12px] font-medium tabular-nums transition-colors disabled:opacity-50 {selectedTf ===
							tf
								? 'btn-kumo text-white'
								: 'text-[#98989d] hover:text-white'}"
						>
							{tf.toUpperCase()}
						</button>
					{/each}
				</div>
			</div>

			<div class="flex w-full items-center gap-2 sm:w-auto">
				<div class="relative flex-1 sm:w-52">
					<Search
						class="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#8e8e93]"
						aria-hidden="true"
					/>
					<input
						type="text"
						bind:value={searchQuery}
						placeholder="Cari koin..."
						class="w-full rounded-xl bg-[#141416] py-2 pr-3 pl-8 text-[13px] text-white placeholder-[#8e8e93] focus:ring-2 focus:ring-[#30d158] focus:outline-none"
					/>
				</div>

				<button
					type="button"
					onclick={() => fetchScannerData()}
					disabled={loading}
					class="btn-kumo-secondary inline-flex shrink-0 cursor-pointer items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium disabled:opacity-50"
				>
					<RefreshCw
						class="h-3.5 w-3.5 {loading ? 'animate-spin text-[#30d158]' : ''}"
						aria-hidden="true"
					/>
					<span class="hidden sm:inline">Muat ulang</span>
				</button>
			</div>
		</div>

		<!-- Filter Pills -->
		<div class="flex flex-wrap items-center gap-1.5">
			{#each filterOptions as opt (opt.id)}
				<button
					type="button"
					onclick={() => (filterMode = opt.id)}
					class="cursor-pointer rounded-full px-3 py-1 text-[12px] font-medium transition-colors {filterMode ===
					opt.id
						? 'bg-[#30d158] font-semibold text-black'
						: 'bg-[#141416] text-[#98989d] hover:bg-[#2c2c2e] hover:text-white'}"
				>
					{opt.label}
				</button>
			{/each}
		</div>
	</div>

	<!-- Content States -->
	{#if loading && coins.length === 0}
		<div
			class="flex flex-col items-center justify-center gap-2 rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] py-16 text-[13px] text-[#8e8e93]"
		>
			<RefreshCw class="h-5 w-5 animate-spin text-[#30d158]" aria-hidden="true" />
			<span>Memindai {EXCHANGE_META[selectedExchange].label}...</span>
		</div>
	{:else if error}
		<div
			class="flex items-center justify-center gap-2 rounded-[20px] border border-[#ff453a]/25 bg-[#ff453a]/10 px-4 py-8 text-[13px] text-[#ff453a]"
		>
			<ShieldAlert class="h-4 w-4 shrink-0" aria-hidden="true" />
			<span>{error}</span>
		</div>
	{:else if processedCoins.length === 0}
		<div
			class="rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] py-14 text-center text-[13px] text-[#8e8e93]"
		>
			Tidak ada pair yang cocok dengan filter saat ini.
		</div>
	{:else}
		<!-- Desktop Table -->
		<div
			class="hidden overflow-hidden rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] md:block"
		>
			<div class="overflow-x-auto">
				<table class="w-full text-left text-[13px] text-[#f5f5f7]">
					<thead class="border-b border-white/[0.06] bg-[#141416] text-[12px] text-[#8e8e93]">
						<tr>
							<th class="w-10 px-3 py-3 text-center font-medium" aria-label="Favorit">
								<Star class="mx-auto h-3.5 w-3.5 text-[#636366]" aria-hidden="true" />
							</th>
							<th class="px-3 py-3 font-medium">Pair</th>
							<th class="px-3 py-3 font-medium">
								<button
									type="button"
									onclick={() => toggleSort('turnover')}
									class="inline-flex cursor-pointer items-center gap-1 hover:text-white"
								>
									<span>Volume 24j</span>
									<ArrowUpDown class="h-3 w-3 opacity-60" aria-hidden="true" />
								</button>
							</th>
							<th class="px-3 py-3 font-medium">
								<button
									type="button"
									onclick={() => toggleSort('change')}
									class="inline-flex cursor-pointer items-center gap-1 hover:text-white"
								>
									<span>Harga (24j)</span>
									<ArrowUpDown class="h-3 w-3 opacity-60" aria-hidden="true" />
								</button>
							</th>
							<th class="px-3 py-3 font-medium">
								<button
									type="button"
									onclick={() => toggleSort('rsi')}
									class="inline-flex cursor-pointer items-center gap-1 hover:text-white"
								>
									<span>RSI</span>
									<ArrowUpDown class="h-3 w-3 opacity-60" aria-hidden="true" />
								</button>
							</th>
							<th class="px-3 py-3 font-medium">
								<button
									type="button"
									onclick={() => toggleSort('rvol')}
									class="inline-flex cursor-pointer items-center gap-1 hover:text-white"
								>
									<span>RVol</span>
									<ArrowUpDown class="h-3 w-3 opacity-60" aria-hidden="true" />
								</button>
							</th>
							<th class="px-3 py-3 font-medium">Zona & struktur</th>
							<th class="px-3 py-3 text-center font-medium">Sinyal</th>
							<th class="px-3 py-3 text-center font-medium">
								<button
									type="button"
									onclick={() => toggleSort('score')}
									class="inline-flex cursor-pointer items-center gap-1 hover:text-white"
								>
									<span>Skor</span>
									<ArrowUpDown class="h-3 w-3 opacity-60" aria-hidden="true" />
								</button>
							</th>
							<th class="hidden px-3 py-3 font-medium xl:table-cell">Target</th>
							<th class="w-10 px-3 py-3 text-right font-medium"></th>
						</tr>
					</thead>

					<tbody class="divide-y divide-white/[0.05]">
						{#each processedCoins as coin (coin.symbol)}
							{@const isWatchlist = marketStore.watchlist.includes(coin.symbol)}
							{@const tag = setupTag(coin)}
							<tr
								onclick={() => handleSelectCoin(coin.symbol)}
								class="group cursor-pointer transition-colors hover:bg-white/[0.03]"
							>
								<td class="px-3 py-3 text-center" onclick={(e) => e.stopPropagation()}>
									<button
										type="button"
										onclick={() => toggleWatchlist(coin.symbol)}
										aria-label={isWatchlist
											? `Hapus ${coin.symbol} dari watchlist`
											: `Simpan ${coin.symbol} ke watchlist`}
										class="cursor-pointer rounded-md p-1 text-[#636366] transition-colors hover:text-[#ffd60a]"
									>
										<Star
											class="h-3.5 w-3.5 {isWatchlist ? 'fill-[#ffd60a] text-[#ffd60a]' : ''}"
											aria-hidden="true"
										/>
									</button>
								</td>

								<td class="px-3 py-3">
									<div class="flex items-center gap-1.5">
										<span class="font-semibold text-white">{coin.baseCoin}</span>
										<span class="text-[11px] text-[#8e8e93]">USDT</span>
									</div>
									{#if tag}
										<div class="mt-0.5 text-[11px] font-medium text-[#5ee580]">{tag}</div>
									{/if}
								</td>

								<td class="px-3 py-3 tabular-nums">
									<div class="text-[#d1d1d6]">{formatTurnover(coin.turnover24h)}</div>
									{#if hasDerivatives}
										<div
											class="mt-0.5 text-[11px] {coin.fundingRate > 0.0004
												? 'text-[#ff453a]'
												: coin.fundingRate < -0.0002
													? 'text-[#30d158]'
													: 'text-[#8e8e93]'}"
										>
											Fund {(coin.fundingRate * 100).toFixed(4)}%
										</div>
									{/if}
								</td>

								<td class="px-3 py-3 tabular-nums">
									<div class="font-medium text-white">${formatPrice(coin.price)}</div>
									<div
										class="mt-0.5 text-[11px] font-medium {coin.priceChangePercent24h >= 0
											? 'text-[#30d158]'
											: 'text-[#ff453a]'}"
									>
										{coin.priceChangePercent24h >= 0 ? '+' : ''}{coin.priceChangePercent24h.toFixed(
											2
										)}%
									</div>
								</td>

								<td class="px-3 py-3 tabular-nums">
									{#if coin.rsi !== null}
										<span
											class="font-medium {coin.rsi > 70
												? 'text-[#ff453a]'
												: coin.rsi < 30
													? 'text-[#30d158]'
													: 'text-[#d1d1d6]'}"
										>
											{coin.rsi}
										</span>
									{:else}
										<span class="text-[#636366]">-</span>
									{/if}
								</td>

								<td class="px-3 py-3 tabular-nums">
									{#if coin.rvol !== null}
										<span
											class="font-medium {coin.rvol >= 1.2 ? 'text-[#ffd60a]' : 'text-[#d1d1d6]'}"
										>
											{coin.rvol}x
										</span>
									{:else}
										<span class="text-[#636366]">-</span>
									{/if}
								</td>

								<td class="px-3 py-3">
									<div class="flex flex-wrap items-center gap-1.5">
										<span
											class="rounded-full px-2 py-0.5 text-[11px] font-medium {ictBadgeClass(
												coin.ictZone
											)}"
										>
											{ictLabel(coin.ictZone)}
										</span>
										<span class="text-[12px] text-[#98989d]">
											{biasLabel(coin.structure.bias)}
										</span>
									</div>
								</td>

								<td class="px-3 py-3 text-center">
									<span
										class="inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold {directionBadgeClass(
											coin.signal.direction
										)}"
									>
										{directionLabel(coin.signal.direction)}
									</span>
								</td>

								<td class="px-3 py-3 text-center tabular-nums">
									<div class="flex flex-col items-center gap-1">
										<span
											class="text-[13px] font-semibold {coin.signal.score >= 70
												? 'text-[#30d158]'
												: coin.signal.score >= 55
													? 'text-[#ffd60a]'
													: 'text-[#98989d]'}"
										>
											{coin.signal.score}
										</span>
										<div class="h-1 w-12 overflow-hidden rounded-full bg-[#2c2c2e]">
											<div
												class="h-full rounded-full {coin.signal.score >= 70
													? 'bg-[#30d158]'
													: coin.signal.score >= 55
														? 'bg-[#ffd60a]'
														: 'bg-[#636366]'}"
												style="width: {coin.signal.score}%"
											></div>
										</div>
									</div>
								</td>

								<td class="hidden px-3 py-3 xl:table-cell">
									{#if coin.signal.direction === 'LONG' || coin.signal.direction === 'SHORT'}
										<div class="text-[12px] text-[#f5f5f7] tabular-nums">
											{coin.signal.riskReward}R · {coin.signal.probability}%
										</div>
										<div class="mt-0.5 max-w-[160px] truncate text-[11px] text-[#8e8e93]">
											{coin.signal.strategy}
										</div>
									{:else}
										<span class="text-[11px] text-[#636366]">Belum aktif</span>
									{/if}
								</td>

								<td class="px-3 py-3 text-right">
									<ChevronRight
										class="ml-auto h-4 w-4 text-[#636366] transition-transform group-hover:translate-x-0.5 group-hover:text-white"
										aria-hidden="true"
									/>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</div>

		<!-- Mobile Card List -->
		<div class="flex flex-col gap-2.5 md:hidden">
			{#each processedCoins as coin (coin.symbol)}
				{@const isWatchlist = marketStore.watchlist.includes(coin.symbol)}
				{@const tag = setupTag(coin)}
				<div
					role="button"
					tabindex="0"
					onclick={() => handleSelectCoin(coin.symbol)}
					onkeydown={(e) => {
						if (e.key === 'Enter' || e.key === ' ') handleSelectCoin(coin.symbol);
					}}
					class="cursor-pointer rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-4 transition-colors active:bg-[#2c2c2e]"
				>
					<div class="flex items-start justify-between gap-2">
						<div class="flex items-center gap-2">
							<button
								type="button"
								onclick={(e) => {
									e.stopPropagation();
									toggleWatchlist(coin.symbol);
								}}
								aria-label={isWatchlist
									? `Hapus ${coin.symbol} dari watchlist`
									: `Simpan ${coin.symbol} ke watchlist`}
								class="cursor-pointer p-0.5 text-[#636366]"
							>
								<Star
									class="h-4 w-4 {isWatchlist ? 'fill-[#ffd60a] text-[#ffd60a]' : ''}"
									aria-hidden="true"
								/>
							</button>
							<div>
								<div class="flex items-baseline gap-1">
									<span class="text-[15px] font-semibold text-white">{coin.baseCoin}</span>
									<span class="text-[11px] text-[#8e8e93]">USDT</span>
								</div>
								<div class="text-[11px] text-[#8e8e93] tabular-nums">
									Vol {formatTurnover(coin.turnover24h)}
									{#if hasDerivatives}
										· Fund {(coin.fundingRate * 100).toFixed(3)}%
									{/if}
								</div>
							</div>
						</div>

						<div class="text-right tabular-nums">
							<div class="text-[15px] font-semibold text-white">${formatPrice(coin.price)}</div>
							<div
								class="text-[12px] font-medium {coin.priceChangePercent24h >= 0
									? 'text-[#30d158]'
									: 'text-[#ff453a]'}"
							>
								{coin.priceChangePercent24h >= 0 ? '+' : ''}{coin.priceChangePercent24h.toFixed(2)}%
							</div>
						</div>
					</div>

					<div class="mt-3 flex flex-wrap items-center justify-between gap-2">
						<div class="flex flex-wrap items-center gap-1.5">
							<span
								class="rounded-full px-2.5 py-0.5 text-[11px] font-semibold {directionBadgeClass(
									coin.signal.direction
								)}"
							>
								{directionLabel(coin.signal.direction)}
							</span>
							<span
								class="rounded-full px-2 py-0.5 text-[11px] font-medium {ictBadgeClass(
									coin.ictZone
								)}"
							>
								{ictLabel(coin.ictZone)}
							</span>
							{#if tag}
								<span class="rounded-full bg-[#30d158]/12 px-2 py-0.5 text-[11px] text-[#5ee580]">
									{tag}
								</span>
							{/if}
						</div>

						<div class="flex items-center gap-3 text-[12px] text-[#98989d] tabular-nums">
							<span>RSI {coin.rsi ?? '-'}</span>
							<span>RVol {coin.rvol ? `${coin.rvol}x` : '-'}</span>
							<span
								class="font-semibold {coin.signal.score >= 70
									? 'text-[#30d158]'
									: coin.signal.score >= 55
										? 'text-[#ffd60a]'
										: 'text-[#d1d1d6]'}"
							>
								{coin.signal.score}
							</span>
						</div>
					</div>
				</div>
			{/each}
		</div>
	{/if}
</div>
