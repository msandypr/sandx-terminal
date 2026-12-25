<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { marketStore } from '$lib/stores/market.svelte';
	import { EXCHANGE_META, isGoldSymbol, type ExchangeId } from '$lib/types/market';
	import { getWorldMarketStatus } from '$lib/analysis/session';
	import { computeSquarifiedTreemap } from '$lib/utils/treemap';
	import { formatPrice } from '$lib/utils';
	import {
		CandlestickChart,
		Coins,
		RefreshCw,
		ArrowUpRight,
		ExternalLink,
		Newspaper,
		TrendingUp,
		TrendingDown,
		Flame,
		RadioTower,
		History,
		BookOpen,
		ChevronDown,
		ChevronRight,
		Activity,
		Minus
	} from 'lucide-svelte';
	import SandxLogo from '$lib/components/layout/SandxLogo.svelte';

	type MarketSymbol = {
		symbol: string;
		baseCoin: string;
		price: number;
		priceChangePercent24h: number;
		turnover24h: number;
	};

	type FearGreed = {
		value: number;
		classification: string;
		timestamp: number;
	};

	type NewsItem = {
		title: string;
		link: string;
		pubDate: number;
		source: string;
	};

	type GlobalStats = {
		totalMarketCap: number;
		totalVolume24h: number;
		btcDominance: number;
		ethDominance: number;
		marketCapChange24h: number;
	};

	type HeatmapCoin = {
		id: string;
		symbol: string;
		name: string;
		image: string;
		price: number;
		marketCap: number;
		volume24h: number;
		change1h: number;
		change24h: number;
		change7d: number;
	};

	type HeatmapTf = '1h' | '24h' | '7d';
	type HeatmapMetric = 'marketCap' | 'volume';
	type HeatmapSubset = 'top100' | 'top50' | 'noBtcEth';
	type MinVolFilter = 1_000_000 | 10_000_000 | 50_000_000;

	type BtcDailyBias = {
		direction: 'NAIK' | 'TURUN' | 'NETRAL';
		confidence: number;
		summary: string;
		currentPrice: number;
		sellZoneLow: number;
		sellZoneHigh: number;
		invalidationLevel: number;
		invalidationRule: string;
		buyZoneLow: number;
		buyZoneHigh: number;
		floorPrice: number;
		rangePercent: number;
		updatedAt: number;
	};

	type TopSetupPick = {
		symbol: string;
		baseCoin: string;
		timeframe: string;
		exchange: ExchangeId;
		isActionable: boolean;
		direction: 'LONG' | 'SHORT' | 'WAIT' | 'NO_TRADE';
		score: number;
		probability: number;
		expectancy: number;
		riskReward: number;
		entry: number;
		stopLoss: number;
		takeProfit: number;
		strategy: string;
		reasons: string[];
		risks: string[];
		candidatesScanned: number;
		updatedAt: number;
	};

	const STABLE_COINS = new Set([
		'USDT',
		'USDC',
		'USDS',
		'FDUSD',
		'TUSD',
		'USDE',
		'USD1',
		'USDP',
		'DAI',
		'BUSD',
		'RLUSD',
		'XUSD',
		'EUR',
		'EURI',
		'AEUR',
		'USTC',
		'BFUSD',
		'USDD',
		'USDG',
		'USYC'
	]);

	const FEATURED_ORDER: { symbol: string; label: string }[] = [
		{ symbol: 'BTCUSDT', label: 'Bitcoin' },
		{ symbol: 'ETHUSDT', label: 'Ethereum' },
		{ symbol: 'SOLUSDT', label: 'Solana' },
		{ symbol: 'BNBUSDT', label: 'BNB' },
		{ symbol: 'XRPUSDT', label: 'XRP' },
		{ symbol: 'PAXGUSDT', label: 'Gold (PAXG)' }
	];

	let allSymbols = $state<MarketSymbol[]>([]);
	let activeExchange = $state<ExchangeId>('binance_spot');
	let loadingMarket = $state(false);
	let marketError = $state<string | null>(null);
	let updatedAt = $state<number | null>(null);

	let fearGreed = $state<FearGreed | null>(null);
	let news = $state<NewsItem[]>([]);
	let globalStats = $state<GlobalStats | null>(null);
	let heatmapSource = $state<HeatmapCoin[]>([]);
	let loadingOverview = $state(false);

	let btcDailyBias = $state<BtcDailyBias | null>(null);
	let topSetup = $state<TopSetupPick | null>(null);
	let loadingFocus = $state(false);
	let focusController: AbortController | null = null;

	// Heatmap controls
	let heatmapTf = $state<HeatmapTf>('24h');
	let heatmapMetric = $state<HeatmapMetric>('marketCap');
	let heatmapSubset = $state<HeatmapSubset>('top100');
	let hoveredCoin = $state<HeatmapCoin | null>(null);

	// Top Gainer & Loser control
	let minVolume = $state<MinVolFilter>(1_000_000);
	let isLaunchMenuOpen = $state(false);

	let nowMs = $state(Date.now());
	let clockTimer: ReturnType<typeof setInterval> | null = null;
	let refreshTimer: ReturnType<typeof setInterval> | null = null;
	let marketController: AbortController | null = null;
	let overviewController: AbortController | null = null;

	let worldStatus = $derived(getWorldMarketStatus(nowMs));

	let wibDateShort = $derived(
		new Date(nowMs).toLocaleDateString('id-ID', {
			timeZone: 'Asia/Jakarta',
			weekday: 'long',
			day: 'numeric',
			month: 'long'
		})
	);

	let cryptoUniverse = $derived(allSymbols.filter((s) => !STABLE_COINS.has(s.baseCoin)));

	let featuredAssets = $derived.by(() => {
		const list: (MarketSymbol & { label: string })[] = [];
		for (const f of FEATURED_ORDER) {
			const match = allSymbols.find((item) => item.symbol === f.symbol);
			if (match) list.push({ ...match, label: f.label });
		}
		return list;
	});

	let btcCoin = $derived(
		heatmapSource.find((c) => c.symbol === 'BTC') ??
			allSymbols.find((s) => s.symbol === 'BTCUSDT') ??
			null
	);

	let btcPrice = $derived(btcCoin ? btcCoin.price : 0);
	let btcChange24h = $derived.by(() => {
		const cg = heatmapSource.find((c) => c.symbol === 'BTC');
		if (cg) return cg.change24h;
		const spot = allSymbols.find((s) => s.symbol === 'BTCUSDT');
		return spot ? spot.priceChangePercent24h : 0;
	});

	function getCoinChange(c: HeatmapCoin, tf: HeatmapTf): number {
		if (tf === '1h') return c.change1h;
		if (tf === '7d') return c.change7d;
		return c.change24h;
	}

	let filteredHeatmapCoins = $derived.by(() => {
		let base = heatmapSource;
		if (base.length === 0) return [];
		if (heatmapSubset === 'top50') base = base.slice(0, 50);
		if (heatmapSubset === 'noBtcEth') {
			base = base.filter((c) => c.symbol !== 'BTC' && c.symbol !== 'ETH');
		}
		return base;
	});

	let heatmapBreadth = $derived.by(() => {
		const list = filteredHeatmapCoins;
		if (list.length === 0) return { up: 0, down: 0, upPct: 50 };
		let up = 0;
		let down = 0;
		for (const c of list) {
			const ch = getCoinChange(c, heatmapTf);
			if (ch >= 0) up += 1;
			else down += 1;
		}
		return { up, down, upPct: Math.round((up / list.length) * 100) };
	});

	let treemapRects = $derived.by(() => {
		const inputs = filteredHeatmapCoins.map((coin) => {
			const rawVal = heatmapMetric === 'marketCap' ? coin.marketCap : coin.volume24h;
			// Power scaling (^0.62) keeps large caps dominant while keeping altcoins visible & clickable.
			return {
				...coin,
				weight: Math.pow(Math.max(rawVal, 1), 0.62)
			};
		});
		return computeSquarifiedTreemap(inputs, 1200, 620);
	});

	let moversPool = $derived(cryptoUniverse.filter((c) => c.turnover24h >= minVolume));

	let topGainers = $derived(
		[...moversPool].sort((a, b) => b.priceChangePercent24h - a.priceChangePercent24h).slice(0, 10)
	);
	let topLosers = $derived(
		[...moversPool].sort((a, b) => a.priceChangePercent24h - b.priceChangePercent24h).slice(0, 10)
	);
	let topVolume = $derived(
		[...moversPool].sort((a, b) => b.turnover24h - a.turnover24h).slice(0, 10)
	);

	let maxGain = $derived(
		topGainers.length > 0
			? Math.max(...topGainers.map((c) => Math.max(c.priceChangePercent24h, 0.1)))
			: 1
	);
	let maxLoss = $derived(
		topLosers.length > 0
			? Math.max(...topLosers.map((c) => Math.max(Math.abs(c.priceChangePercent24h), 0.1)))
			: 1
	);

	let marketBreadth = $derived.by(() => {
		if (cryptoUniverse.length === 0) {
			return { gainers: 0, losers: 0, total: 0, avgChange: 0, gainPct: 50 };
		}
		let gainers = 0;
		let losers = 0;
		let sum = 0;
		for (const item of cryptoUniverse) {
			sum += item.priceChangePercent24h;
			if (item.priceChangePercent24h > 0.1) gainers += 1;
			else if (item.priceChangePercent24h < -0.1) losers += 1;
		}
		const total = cryptoUniverse.length;
		return {
			gainers,
			losers,
			total,
			avgChange: Number((sum / total).toFixed(2)),
			gainPct: Math.round((gainers / total) * 100)
		};
	});

	let fngLabel = $derived.by(() => {
		if (!fearGreed) return '';
		const cls = fearGreed.classification.toLowerCase();
		if (cls.includes('extreme fear')) return 'Extreme Fear';
		if (cls.includes('fear')) return 'Fear';
		if (cls.includes('extreme greed')) return 'Extreme Greed';
		if (cls.includes('greed')) return 'Greed';
		return 'Netral';
	});

	let fngColor = $derived.by(() => {
		if (!fearGreed) return '#8e8e93';
		if (fearGreed.value <= 25) return '#ff453a';
		if (fearGreed.value <= 45) return '#ff9f0a';
		if (fearGreed.value <= 55) return '#ffd60a';
		return '#30d158';
	});

	function formatCompactUsd(val: number): string {
		if (val >= 1e12) return `$${(val / 1e12).toFixed(2)}T`;
		if (val >= 1e9) return `$${(val / 1e9).toFixed(2)}B`;
		if (val >= 1e6) return `$${(val / 1e6).toFixed(1)}M`;
		if (val >= 1e3) return `$${(val / 1e3).toFixed(0)}K`;
		return `$${val.toFixed(0)}`;
	}

	function formatUpdatedAt(ts: number | null): string {
		if (!ts) return '--:--:--';
		return new Date(ts).toLocaleTimeString('id-ID', {
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit'
		});
	}

	function formatRelativeTime(ts: number): string {
		const diffMin = Math.max(0, Math.floor((nowMs - ts) / 60000));
		if (diffMin < 1) return 'Baru saja';
		if (diffMin < 60) return `${diffMin} mnt lalu`;
		const diffHr = Math.floor(diffMin / 60);
		if (diffHr < 24) return `${diffHr} jam lalu`;
		return `${Math.floor(diffHr / 24)} hari lalu`;
	}

	function heatmapTileBg(change: number): string {
		const clamped = Math.max(-8, Math.min(8, change));
		const ratio = Math.abs(clamped) / 8;
		if (clamped >= 0.05) {
			// Blend from #262928 (neutral) to #1fa855 (rich calm Apple-dark green).
			const alpha = (0.14 + ratio * 0.62).toFixed(2);
			return `background-color: rgba(48, 209, 88, ${alpha});`;
		}
		if (clamped <= -0.05) {
			const alpha = (0.14 + ratio * 0.62).toFixed(2);
			return `background-color: rgba(255, 69, 58, ${alpha});`;
		}
		return 'background-color: #242426;';
	}

	function directionLabel(dir: string): string {
		if (dir === 'NO_TRADE') return 'No trade';
		if (dir === 'WAIT') return 'Wait';
		return dir === 'LONG' ? 'Long' : 'Short';
	}

	function directionClass(dir: string): string {
		if (dir === 'LONG') return 'bg-[#30d158]/15 text-[#30d158]';
		if (dir === 'SHORT') return 'bg-[#ff453a]/15 text-[#ff453a]';
		if (dir === 'NO_TRADE') return 'bg-[#ffd60a]/12 text-[#ffd60a]';
		return 'bg-[#2c2c2e] text-[#98989d]';
	}

	async function loadMarket(silent = false) {
		marketController?.abort();
		const controller = new AbortController();
		marketController = controller;
		if (!silent) loadingMarket = true;
		marketError = null;
		try {
			const res = await fetch('/api/market/symbols?exchange=binance_spot&limit=450', {
				signal: controller.signal
			});
			const data = await res.json();
			if (controller.signal.aborted) return;
			if (!data.success || !Array.isArray(data.symbols)) {
				throw new Error(data.error || 'Gagal memuat harga pasar');
			}
			allSymbols = data.symbols;
			if (data.exchange && data.exchange in EXCHANGE_META) {
				activeExchange = data.exchange as ExchangeId;
			}
			updatedAt = Date.now();
		} catch (err: unknown) {
			if (err instanceof DOMException && err.name === 'AbortError') return;
			marketError = err instanceof Error ? err.message : 'Gagal memuat ringkasan pasar';
		} finally {
			if (!controller.signal.aborted) loadingMarket = false;
		}
	}

	async function loadOverview() {
		overviewController?.abort();
		const controller = new AbortController();
		overviewController = controller;
		loadingOverview = true;
		try {
			const res = await fetch('/api/dashboard/overview', { signal: controller.signal });
			const data = await res.json();
			if (controller.signal.aborted) return;
			if (data.success) {
				fearGreed = data.fearGreed ?? null;
				news = Array.isArray(data.news) ? data.news : [];
				globalStats = data.globalStats ?? null;
				heatmapSource = Array.isArray(data.heatmapCoins) ? data.heatmapCoins : [];
			}
		} catch {
			// Keep dashboard usable if optional upstream feeds fail.
		} finally {
			if (!controller.signal.aborted) loadingOverview = false;
		}
	}

	function openSymbol(rawSym: string) {
		const sym = rawSym.toUpperCase().endsWith('USDT')
			? rawSym.toUpperCase()
			: `${rawSym.toUpperCase()}USDT`;
		if (isGoldSymbol(sym)) {
			marketStore.setSymbol(
				sym,
				marketStore.timeframe,
				sym === 'XAUUSDT' ? 'binance_perp' : 'binance_spot'
			);
			goto(resolve('/gold'));
		} else {
			marketStore.setSymbol(sym, marketStore.timeframe, activeExchange);
			goto(resolve('/chart'));
		}
	}

	function formatWibTimeShort(ts: number): string {
		return new Date(ts).toLocaleString('id-ID', {
			timeZone: 'Asia/Jakarta',
			day: '2-digit',
			month: 'short',
			hour: '2-digit',
			minute: '2-digit'
		});
	}

	async function loadFocus() {
		focusController?.abort();
		const controller = new AbortController();
		focusController = controller;
		loadingFocus = true;
		try {
			const res = await fetch('/api/dashboard/focus', { signal: controller.signal });
			const data = await res.json();
			if (controller.signal.aborted) return;
			if (data.success) {
				btcDailyBias = data.btcBias ?? null;
				topSetup = data.topSetup ?? null;
			}
		} catch {
			// Keep dashboard usable if focus scan temporarily fails.
		} finally {
			if (!controller.signal.aborted) loadingFocus = false;
		}
	}

	function refreshAll() {
		loadMarket();
		loadOverview();
		loadFocus();
	}

	onMount(() => {
		clockTimer = setInterval(() => {
			nowMs = Date.now();
		}, 1000);
		refreshTimer = setInterval(() => {
			loadMarket(true);
		}, 30000);
		loadMarket();
		loadOverview();
		loadFocus();
	});

	onDestroy(() => {
		if (clockTimer) clearInterval(clockTimer);
		if (refreshTimer) clearInterval(refreshTimer);
		marketController?.abort();
		overviewController?.abort();
		focusController?.abort();
	});
</script>

<svelte:head>
	<title>Dashboard · SANDX Terminal</title>
</svelte:head>

<div class="mx-auto flex max-w-[1600px] flex-col gap-8 pb-12">
	<!-- Header Card with Logo & Kumo Split Button -->
	<header
		class="flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] px-5 py-4"
	>
		<div class="flex flex-wrap items-center gap-4">
			<div class="flex items-center rounded-xl bg-black px-3.5 py-2 ring-1 ring-white/[0.08]">
				<SandxLogo className="h-7 sm:h-8" />
			</div>
			<div class="h-8 w-px bg-white/[0.08] max-sm:hidden"></div>
			<div>
				<div class="text-[12px] text-[#8e8e93]">
					{wibDateShort} · {worldStatus.statusLabel}
				</div>
				<h1 class="mt-0.5 text-[22px] font-bold tracking-tight text-white">Dashboard</h1>
			</div>
		</div>

		<div class="flex flex-wrap items-center gap-2.5">
			<!-- Cloudflare Kumo UI Split Action Button -->
			<div class="relative">
				<div class="btn-kumo-split">
					<a
						href={resolve('/chart')}
						class="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold text-white transition-colors"
					>
						<CandlestickChart class="h-4 w-4" aria-hidden="true" />
						<span>Crypto Chart</span>
					</a>
					<button
						type="button"
						onclick={() => (isLaunchMenuOpen = !isLaunchMenuOpen)}
						aria-label="Menu navigasi cepat"
						aria-expanded={isLaunchMenuOpen}
						class="inline-flex items-center justify-center px-2.5 text-white transition-colors"
					>
						<ChevronDown
							class="h-4 w-4 transition-transform duration-150 {isLaunchMenuOpen
								? 'rotate-180'
								: ''}"
							aria-hidden="true"
						/>
					</button>
				</div>

				{#if isLaunchMenuOpen}
					<div
						class="absolute right-0 z-30 mt-2 w-48 overflow-hidden rounded-xl border border-white/[0.12] bg-[#1c1c1e] p-1 shadow-2xl"
						role="menu"
					>
						<a
							href={resolve('/gold')}
							onclick={() => (isLaunchMenuOpen = false)}
							class="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-[#f5f5f7] hover:bg-white/[0.06]"
							role="menuitem"
						>
							<Coins class="h-4 w-4 text-[#ffd60a]" aria-hidden="true" />
							<span>Gold Chart</span>
						</a>
						<a
							href={resolve('/signals')}
							onclick={() => (isLaunchMenuOpen = false)}
							class="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-[#f5f5f7] hover:bg-white/[0.06]"
							role="menuitem"
						>
							<Activity class="h-4 w-4 text-[#30d158]" aria-hidden="true" />
							<span>Crypto Signal</span>
						</a>
						<a
							href={resolve('/scanner')}
							onclick={() => (isLaunchMenuOpen = false)}
							class="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-[#f5f5f7] hover:bg-white/[0.06]"
							role="menuitem"
						>
							<RadioTower class="h-4 w-4 text-[#30d158]" aria-hidden="true" />
							<span>Scanner</span>
						</a>
						<a
							href={resolve('/backtest')}
							onclick={() => (isLaunchMenuOpen = false)}
							class="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-[#f5f5f7] hover:bg-white/[0.06]"
							role="menuitem"
						>
							<History class="h-4 w-4 text-[#d1d1d6]" aria-hidden="true" />
							<span>Backtest</span>
						</a>
					</div>
				{/if}
			</div>

			<a
				href={resolve('/gold')}
				class="btn-kumo-gold inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold"
			>
				<Coins class="h-4 w-4" aria-hidden="true" />
				<span>Gold Chart</span>
			</a>
		</div>
	</header>

	<!-- Grouped Tools Card: Scanner, Backtest, Panduan -->
	<section
		aria-label="Alat dan riset"
		class="grid grid-cols-1 divide-y divide-white/[0.06] overflow-hidden rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] md:grid-cols-3 md:divide-x md:divide-y-0"
	>
		<a
			href={resolve('/scanner')}
			class="group flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-white/[0.03]"
		>
			<div class="flex min-w-0 items-center gap-3">
				<div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#30d158]/15">
					<RadioTower class="h-4 w-4 text-[#30d158]" aria-hidden="true" />
				</div>
				<div class="min-w-0">
					<div class="flex items-center gap-2">
						<span class="text-[14px] font-semibold text-white">Scanner</span>
						<span class="text-[11px] font-medium text-[#30d158]">Live</span>
					</div>
					<div class="truncate text-[12px] text-[#8e8e93]">Pindai pair volume tertinggi.</div>
				</div>
			</div>
			<ChevronRight
				class="h-4 w-4 shrink-0 text-[#636366] transition-transform group-hover:translate-x-0.5 group-hover:text-white"
				aria-hidden="true"
			/>
		</a>

		<a
			href={resolve('/backtest')}
			class="group flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-white/[0.03]"
		>
			<div class="flex min-w-0 items-center gap-3">
				<div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.08]">
					<History class="h-4 w-4 text-[#f5f5f7]" aria-hidden="true" />
				</div>
				<div class="min-w-0">
					<div class="text-[14px] font-semibold text-white">Backtest</div>
					<div class="truncate text-[12px] text-[#8e8e93]">
						Uji strategi dengan biaya & warm-up.
					</div>
				</div>
			</div>
			<ChevronRight
				class="h-4 w-4 shrink-0 text-[#636366] transition-transform group-hover:translate-x-0.5 group-hover:text-white"
				aria-hidden="true"
			/>
		</a>

		<a
			href={resolve('/guide')}
			class="group flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-white/[0.03]"
		>
			<div class="flex min-w-0 items-center gap-3">
				<div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#bf5af2]/15">
					<BookOpen class="h-4 w-4 text-[#bf5af2]" aria-hidden="true" />
				</div>
				<div class="min-w-0">
					<div class="text-[14px] font-semibold text-white">Panduan</div>
					<div class="truncate text-[12px] text-[#8e8e93]">Chart, ICT, sinyal, dan risiko.</div>
				</div>
			</div>
			<ChevronRight
				class="h-4 w-4 shrink-0 text-[#636366] transition-transform group-hover:translate-x-0.5 group-hover:text-white"
				aria-hidden="true"
			/>
		</a>
	</section>

	<!-- 1. FOKUS HARI INI -->
	<section class="flex flex-col gap-3">
		<div class="px-1">
			<div class="text-[11px] font-semibold tracking-wider text-[#30d158] uppercase">
				Fokus hari ini
			</div>
			<h2 class="mt-0.5 text-[22px] font-bold tracking-tight text-white">Signal, bias & news</h2>
			<p class="mt-0.5 text-[13px] text-[#8e8e93]">Cek ini sebelum buka posisi.</p>
		</div>

		<div class="grid grid-cols-1 gap-4 lg:grid-cols-12">
			<!-- Left: Highest-Conviction Signal Pick -->
			<div
				class="flex flex-col justify-between gap-4 rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-5 lg:col-span-7"
			>
				<div class="flex flex-wrap items-start justify-between gap-3">
					<div>
						<div class="text-[11px] font-semibold tracking-wide text-[#8e8e93] uppercase">
							{topSetup?.isActionable
								? 'Setup probabilitas tertinggi'
								: 'Kandidat terkuat saat ini'}
						</div>
						{#if topSetup}
							<div class="mt-1 flex flex-wrap items-center gap-2">
								<span class="text-[22px] font-bold tracking-tight text-white">
									{topSetup.symbol}
								</span>
								<span
									class="rounded-full bg-[#141416] px-2.5 py-0.5 text-[11px] font-medium text-[#d1d1d6]"
								>
									{EXCHANGE_META[topSetup.exchange].label}
								</span>
								<span
									class="rounded-full bg-[#141416] px-2.5 py-0.5 text-[11px] font-medium text-[#98989d] tabular-nums"
								>
									{topSetup.timeframe.toUpperCase()}
								</span>
							</div>
							<p class="mt-1 text-[12px] text-[#8e8e93]">
								{topSetup.strategy} · dari {topSetup.candidatesScanned} pair likuid
							</p>
						{:else}
							<div class="mt-1 text-[18px] font-bold text-white">Memindai setup terbaik...</div>
						{/if}
					</div>

					{#if topSetup}
						<span
							class="rounded-full px-3 py-1 text-[12px] font-semibold {directionClass(
								topSetup.direction
							)}"
						>
							{directionLabel(topSetup.direction)}
						</span>
					{/if}
				</div>

				{#if loadingFocus && !topSetup}
					<div class="h-[168px] animate-pulse rounded-2xl bg-[#141416]"></div>
				{:else if topSetup}
					<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
						<div class="rounded-2xl bg-[#141416] p-3">
							<div class="text-[11px] text-[#8e8e93]">Skor</div>
							<div class="mt-1 text-[20px] font-semibold text-white tabular-nums">
								{topSetup.score}<span class="text-[12px] font-normal text-[#8e8e93]">/100</span>
							</div>
						</div>
						<div class="rounded-2xl bg-[#141416] p-3">
							<div class="text-[11px] text-[#8e8e93]">Probabilitas</div>
							<div class="mt-1 text-[20px] font-semibold text-[#5ee580] tabular-nums">
								{topSetup.probability}%
							</div>
						</div>
						<div class="rounded-2xl bg-[#141416] p-3">
							<div class="text-[11px] text-[#8e8e93]">Expectancy</div>
							<div
								class="mt-1 text-[20px] font-semibold tabular-nums {topSetup.expectancy > 0
									? 'text-[#30d158]'
									: 'text-[#d1d1d6]'}"
							>
								{topSetup.expectancy > 0 ? `+${topSetup.expectancy}R` : `${topSetup.expectancy}R`}
							</div>
						</div>
						<div class="rounded-2xl bg-[#141416] p-3">
							<div class="text-[11px] text-[#8e8e93]">R:R</div>
							<div class="mt-1 text-[20px] font-semibold text-white tabular-nums">
								{topSetup.riskReward > 0 ? `1 : ${topSetup.riskReward}` : '-'}
							</div>
						</div>
					</div>

					{#if topSetup.isActionable}
						<div
							class="grid grid-cols-3 gap-2 rounded-2xl bg-[#141416] px-4 py-3 text-[13px] tabular-nums"
						>
							<div>
								<div class="text-[11px] text-[#8e8e93]">Entry</div>
								<div class="mt-0.5 font-semibold text-white">${formatPrice(topSetup.entry)}</div>
							</div>
							<div>
								<div class="text-[11px] text-[#8e8e93]">Stop Loss</div>
								<div class="mt-0.5 font-semibold text-[#ff453a]">
									${formatPrice(topSetup.stopLoss)}
								</div>
							</div>
							<div>
								<div class="text-[11px] text-[#8e8e93]">Take Profit</div>
								<div class="mt-0.5 font-semibold text-[#30d158]">
									${formatPrice(topSetup.takeProfit)}
								</div>
							</div>
						</div>
					{:else}
						<div class="rounded-2xl bg-[#141416] px-4 py-3 text-[12px] text-[#ffd60a]">
							Belum ada pair yang lolos ambang ketat (skor ≥ 70, EV positif, R:R ≥ 1.5). Menampilkan
							kandidat pantauan terkuat.
						</div>
					{/if}

					{#if topSetup.reasons.length > 0}
						<ul class="flex flex-col gap-1 text-[12px] text-[#d1d1d6]">
							{#each topSetup.reasons as reason (reason)}
								<li class="flex items-start gap-2">
									<span class="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#30d158]"></span>
									<span>{reason}</span>
								</li>
							{/each}
						</ul>
					{/if}
				{:else}
					<div class="rounded-2xl bg-[#141416] px-4 py-10 text-center text-[13px] text-[#8e8e93]">
						Gagal memindai kandidat sinyal saat ini.
					</div>
				{/if}

				<div class="flex flex-wrap items-center justify-between gap-3 pt-1">
					<div class="flex flex-wrap items-center gap-1.5">
						{#each worldStatus.markets as m (m.name)}
							<span
								class="rounded-full px-2.5 py-0.5 text-[11px] font-medium"
								style={m.isOpen
									? `background-color: ${m.color}1f; color: ${m.color}`
									: 'background-color: rgba(255,255,255,0.04); color: #636366'}
							>
								{m.name}
							</span>
						{/each}
					</div>

					<div class="flex items-center gap-2">
						<button
							type="button"
							onclick={() => {
								if (topSetup) {
									marketStore.setSymbol(topSetup.symbol, '1h', topSetup.exchange);
								}
								goto(resolve('/signals'));
							}}
							class="btn-kumo-secondary px-3.5 py-1.5 text-[12px] font-medium"
						>
							Detail Signal
						</button>
						<button
							type="button"
							onclick={() => {
								if (topSetup) openSymbol(topSetup.symbol);
								else goto(resolve('/chart'));
							}}
							class="btn-kumo px-3.5 py-1.5 text-[12px] font-semibold"
						>
							Buka Chart
						</button>
					</div>
				</div>
			</div>

			<!-- Right: BIAS BTC HARI INI (reference card) -->
			<div
				class="flex flex-col justify-between gap-4 rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-5 lg:col-span-5"
			>
				<div class="flex items-center justify-between">
					<span class="text-[11px] font-semibold tracking-wider text-[#8e8e93] uppercase">
						Bias BTC hari ini
					</span>
					<button
						type="button"
						onclick={() => {
							marketStore.setSymbol('BTCUSDT', '1d', activeExchange);
							goto(resolve('/chart'));
						}}
						class="cursor-pointer text-[12px] font-semibold text-[#30d158] hover:text-[#5ee580]"
					>
						Detail →
					</button>
				</div>

				{#if loadingFocus && !btcDailyBias}
					<div class="h-[260px] animate-pulse rounded-2xl bg-[#141416]"></div>
				{:else if btcDailyBias}
					<div class="flex items-start gap-3.5">
						<div
							class="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl {btcDailyBias.direction ===
							'TURUN'
								? 'bg-[#ff453a]/14 text-[#ff453a]'
								: btcDailyBias.direction === 'NAIK'
									? 'bg-[#30d158]/14 text-[#30d158]'
									: 'bg-[#ffd60a]/14 text-[#ffd60a]'}"
						>
							{#if btcDailyBias.direction === 'TURUN'}
								<TrendingDown class="h-6 w-6" aria-hidden="true" />
							{:else if btcDailyBias.direction === 'NAIK'}
								<TrendingUp class="h-6 w-6" aria-hidden="true" />
							{:else}
								<Minus class="h-6 w-6" aria-hidden="true" />
							{/if}
						</div>

						<div class="min-w-0">
							<div class="flex items-baseline gap-2 tabular-nums">
								<span
									class="text-[26px] leading-none font-bold tracking-tight {btcDailyBias.direction ===
									'TURUN'
										? 'text-[#ff453a]'
										: btcDailyBias.direction === 'NAIK'
											? 'text-[#30d158]'
											: 'text-[#ffd60a]'}"
								>
									{btcDailyBias.direction}
								</span>
								<span class="text-[24px] leading-none font-bold text-white">
									{btcDailyBias.confidence}%
								</span>
							</div>
							<p class="mt-1.5 text-[13px] leading-snug text-[#d1d1d6]">
								{btcDailyBias.summary}
							</p>
						</div>
					</div>

					<!-- Gradient Position Meter -->
					<div class="flex flex-col gap-2">
						<div
							class="relative h-2 w-full rounded-full"
							style="background: linear-gradient(90deg, #64d2ff 0%, #30d158 35%, #ffd60a 68%, #ff453a 100%);"
						>
							<div
								class="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#0b0b0d] bg-[#e5e5ea] shadow-md"
								style="left: {btcDailyBias.rangePercent}%"
							></div>
						</div>
						<div class="flex items-center justify-between text-[11px] font-medium uppercase">
							<span class="text-[#8e8e93]">Lantai</span>
							<span class="text-[#f5f5f7] tabular-nums">
								Sekarang ${formatPrice(btcDailyBias.currentPrice)}
							</span>
							<span class="text-[#8e8e93]">Area jual</span>
						</div>
					</div>

					<!-- Key Levels Box -->
					<div class="divide-y divide-white/[0.06] rounded-2xl bg-[#141416] px-4 text-[13px]">
						<div class="flex items-center justify-between py-2.5">
							<span class="text-[11px] font-medium tracking-wide text-[#8e8e93] uppercase">
								Area jual
							</span>
							<span class="font-semibold text-[#ff453a] tabular-nums">
								${formatPrice(btcDailyBias.sellZoneLow)} - ${formatPrice(btcDailyBias.sellZoneHigh)}
							</span>
						</div>
						<div class="flex items-center justify-between py-2.5">
							<span class="text-[11px] font-medium tracking-wide text-[#8e8e93] uppercase">
								Batas skenario
							</span>
							<span class="font-semibold text-[#ffd60a] tabular-nums">
								${formatPrice(btcDailyBias.invalidationLevel)}
							</span>
						</div>
						<div class="flex items-center justify-between py-2.5">
							<span class="text-[11px] font-medium tracking-wide text-[#8e8e93] uppercase">
								Area beli
							</span>
							<span class="font-semibold text-[#30d158] tabular-nums">
								${formatPrice(btcDailyBias.buyZoneLow)} - ${formatPrice(btcDailyBias.buyZoneHigh)}
							</span>
						</div>
						<div class="flex items-center justify-between py-2.5">
							<span class="text-[11px] font-medium tracking-wide text-[#8e8e93] uppercase">
								Lantai terakhir
							</span>
							<span class="font-semibold text-[#64d2ff] tabular-nums">
								${formatPrice(btcDailyBias.floorPrice)}
							</span>
						</div>
					</div>

					<p class="text-[11px] leading-relaxed text-[#8e8e93] tabular-nums">
						Skenario batal kalau close daily {btcDailyBias.invalidationRule}
						<span class="font-semibold text-[#ffd60a]">
							${formatPrice(btcDailyBias.invalidationLevel)}
						</span>
						· Update {formatWibTimeShort(btcDailyBias.updatedAt)} WIB
					</p>
				{:else}
					<div class="rounded-2xl bg-[#141416] px-4 py-10 text-center text-[13px] text-[#8e8e93]">
						Data bias BTC harian belum tersedia.
					</div>
				{/if}
			</div>
		</div>

		<!-- News Card (clean full-width strip inside Fokus hari ini) -->
		<div class="rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-5">
			<div class="mb-3 flex items-center justify-between">
				<div class="flex items-center gap-2">
					<Newspaper class="h-4 w-4 text-[#8e8e93]" aria-hidden="true" />
					<h3 class="text-[15px] font-semibold text-white">Berita terbaru</h3>
				</div>
				<span class="text-[11px] text-[#8e8e93]">Cointelegraph</span>
			</div>

			{#if loadingOverview && news.length === 0}
				<div class="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
					{#each [1, 2, 3] as n (n)}
						<div class="h-14 animate-pulse rounded-xl bg-[#141416]"></div>
					{/each}
				</div>
			{:else if news.length === 0}
				<div class="rounded-2xl bg-[#141416] px-4 py-6 text-center text-[13px] text-[#8e8e93]">
					Feed berita belum tersedia saat ini.
				</div>
			{:else}
				<div class="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
					{#each news.slice(0, 6) as item (item.link)}
						<!-- eslint-disable svelte/no-navigation-without-resolve -->
						<a
							href={item.link}
							target="_blank"
							rel="noopener noreferrer"
							class="group flex items-start justify-between gap-2.5 rounded-2xl bg-[#141416] p-3.5 transition-colors hover:bg-[#232326]"
						>
							<!-- eslint-enable svelte/no-navigation-without-resolve -->
							<div class="min-w-0">
								<div
									class="line-clamp-2 text-[13px] leading-snug font-medium text-[#f5f5f7] group-hover:text-[#5ee580]"
								>
									{item.title}
								</div>
								<div class="mt-1.5 text-[11px] text-[#8e8e93] tabular-nums">
									{formatRelativeTime(item.pubDate)}
								</div>
							</div>
							<ExternalLink
								class="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#636366] group-hover:text-[#5ee580]"
								aria-hidden="true"
							/>
						</a>
					{/each}
				</div>
			{/if}
		</div>
	</section>

	<!-- 2. MARKET -->
	<section class="flex flex-col gap-3">
		<div class="flex flex-wrap items-end justify-between gap-3 px-1">
			<div>
				<div class="text-[11px] font-semibold tracking-wider text-[#30d158] uppercase">Market</div>
				<h2 class="mt-0.5 text-[22px] font-bold tracking-tight text-white">Pergerakan market</h2>
				<p class="mt-0.5 text-[13px] text-[#8e8e93]">
					Harga & sentimen aset utama, diperbarui otomatis.
				</p>
			</div>

			<div class="flex items-center gap-2 text-[12px] text-[#8e8e93] tabular-nums">
				<span>Update {formatUpdatedAt(updatedAt)}</span>
				<button
					type="button"
					onclick={refreshAll}
					disabled={loadingMarket}
					class="btn-kumo-secondary inline-flex cursor-pointer items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium disabled:opacity-50"
				>
					<RefreshCw
						class="h-3 w-3 {loadingMarket ? 'animate-spin text-[#30d158]' : ''}"
						aria-hidden="true"
					/>
					<span>Perbarui</span>
				</button>
			</div>
		</div>

		<div class="grid grid-cols-1 gap-3 md:grid-cols-3">
			<div class="rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-4">
				<div class="flex items-baseline justify-between gap-2">
					<span class="text-[12px] text-[#8e8e93]">Fear & Greed Index</span>
					{#if fearGreed}
						<span class="text-[12px] font-semibold" style="color: {fngColor}">{fngLabel}</span>
					{/if}
				</div>
				{#if fearGreed}
					<div class="mt-1.5 flex items-baseline gap-1.5">
						<span class="text-[24px] font-bold tracking-tight text-white tabular-nums">
							{fearGreed.value}
						</span>
						<span class="text-[12px] text-[#8e8e93]">/ 100</span>
					</div>
					<div class="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#141416]">
						<div
							class="h-full rounded-full"
							style="width: {fearGreed.value}%; background-color: {fngColor}"
						></div>
					</div>
				{:else}
					<div class="mt-2 text-[13px] text-[#8e8e93]">Data sentimen belum tersedia.</div>
				{/if}
			</div>

			<div class="rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-4">
				<div class="flex items-baseline justify-between gap-2">
					<span class="text-[12px] text-[#8e8e93]">Breadth ({marketBreadth.total} aset)</span>
					<span class="text-[12px] font-medium text-[#d1d1d6] tabular-nums">
						{marketBreadth.gainPct}% naik
					</span>
				</div>
				<div class="mt-1.5 flex items-baseline gap-3 text-[16px] font-semibold tabular-nums">
					<span class="text-[#30d158]">{marketBreadth.gainers} naik</span>
					<span class="text-[#ff453a]">{marketBreadth.losers} turun</span>
				</div>
				<div class="mt-3 flex h-1.5 w-full overflow-hidden rounded-full bg-[#141416]">
					<div
						class="h-full bg-[#30d158]"
						style="width: {marketBreadth.total > 0
							? (marketBreadth.gainers / marketBreadth.total) * 100
							: 0}%"
					></div>
					<div
						class="h-full bg-[#ff453a]"
						style="width: {marketBreadth.total > 0
							? (marketBreadth.losers / marketBreadth.total) * 100
							: 0}%"
					></div>
				</div>
			</div>

			<div class="rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-4">
				<div class="flex items-baseline justify-between gap-2">
					<span class="text-[12px] text-[#8e8e93]">Rata-rata 24 jam</span>
					<span class="text-[11px] text-[#8e8e93]">{EXCHANGE_META[activeExchange].label}</span>
				</div>
				<div
					class="mt-1.5 text-[24px] font-bold tracking-tight tabular-nums {marketBreadth.avgChange >=
					0
						? 'text-[#30d158]'
						: 'text-[#ff453a]'}"
				>
					{marketBreadth.avgChange >= 0 ? '+' : ''}{marketBreadth.avgChange}%
				</div>
				<div class="mt-1 text-[11px] text-[#8e8e93]">Pair USDT spot tanpa stablecoin.</div>
			</div>
		</div>

		{#if marketError && featuredAssets.length === 0}
			<div
				class="rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] px-4 py-6 text-center text-[13px] text-[#8e8e93]"
			>
				{marketError}
			</div>
		{:else if featuredAssets.length > 0}
			<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
				{#each featuredAssets as item (item.symbol)}
					{@const up = item.priceChangePercent24h >= 0}
					{@const gold = isGoldSymbol(item.symbol)}
					<button
						type="button"
						onclick={() => openSymbol(item.symbol)}
						class="group flex cursor-pointer flex-col gap-1.5 rounded-[18px] border border-white/[0.06] bg-[#1c1c1e] p-3.5 text-left transition-colors hover:bg-[#232326]"
					>
						<div class="flex items-center justify-between">
							<span class="text-[12px] font-semibold {gold ? 'text-[#ffd60a]' : 'text-[#d1d1d6]'}">
								{item.baseCoin}
							</span>
							<ArrowUpRight
								class="h-3.5 w-3.5 text-[#636366] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-white"
								aria-hidden="true"
							/>
						</div>
						<div class="text-[16px] font-semibold text-white tabular-nums">
							${formatPrice(item.price)}
						</div>
						<div
							class="text-[11px] font-semibold tabular-nums {up
								? 'text-[#30d158]'
								: 'text-[#ff453a]'}"
						>
							{up ? '+' : ''}{item.priceChangePercent24h.toFixed(2)}%
						</div>
					</button>
				{/each}
			</div>
		{/if}
	</section>

	<!-- 3. HEATMAP & TOP MOVERS (Squarified Treemap) -->
	<section class="flex flex-col gap-3.5">
		<div class="px-1">
			<div class="text-[11px] font-semibold tracking-wider text-[#30d158] uppercase">Market</div>
			<h2 class="mt-0.5 text-[24px] font-bold tracking-tight text-white">Heatmap & Top Movers</h2>
			<p class="mt-0.5 text-[13px] text-[#8e8e93]">
				Lihat dalam sekejap koin mana yang hijau dan merah, siapa yang memimpin, dan ke mana uang
				mengalir hari ini.
			</p>
		</div>

		<!-- 4 Global KPI Cards -->
		<div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
			<div class="rounded-[18px] border border-white/[0.06] bg-[#1c1c1e] p-4">
				<div class="text-[11px] font-medium tracking-wide text-[#8e8e93] uppercase">
					Total market cap
				</div>
				<div class="mt-1.5 text-[22px] font-bold text-white tabular-nums">
					{globalStats ? formatCompactUsd(globalStats.totalMarketCap) : '-'}
				</div>
				{#if globalStats}
					<div
						class="mt-0.5 text-[12px] font-medium tabular-nums {globalStats.marketCapChange24h >= 0
							? 'text-[#30d158]'
							: 'text-[#ff453a]'}"
					>
						{globalStats.marketCapChange24h >= 0 ? '+' : ''}{globalStats.marketCapChange24h}% 24j
					</div>
				{/if}
			</div>

			<div class="rounded-[18px] border border-white/[0.06] bg-[#1c1c1e] p-4">
				<div class="text-[11px] font-medium tracking-wide text-[#8e8e93] uppercase">
					Dominasi BTC
				</div>
				<div class="mt-1.5 text-[22px] font-bold text-white tabular-nums">
					{globalStats ? `${globalStats.btcDominance}%` : '-'}
				</div>
				<div class="mt-0.5 text-[12px] text-[#8e8e93] tabular-nums">
					ETH {globalStats ? `${globalStats.ethDominance}%` : '-'}
				</div>
			</div>

			<div class="rounded-[18px] border border-white/[0.06] bg-[#1c1c1e] p-4">
				<div class="text-[11px] font-medium tracking-wide text-[#8e8e93] uppercase">Volume 24j</div>
				<div class="mt-1.5 text-[22px] font-bold text-white tabular-nums">
					{globalStats ? formatCompactUsd(globalStats.totalVolume24h) : '-'}
				</div>
				<div class="mt-0.5 text-[12px] text-[#8e8e93]">Seluruh market</div>
			</div>

			<button
				type="button"
				onclick={() => openSymbol('BTCUSDT')}
				class="cursor-pointer rounded-[18px] border border-white/[0.06] bg-[#1c1c1e] p-4 text-left transition-colors hover:bg-[#232326]"
			>
				<div class="text-[11px] font-medium tracking-wide text-[#8e8e93] uppercase">Bitcoin</div>
				<div class="mt-1.5 text-[22px] font-bold text-white tabular-nums">
					{btcPrice > 0 ? `$${formatPrice(btcPrice)}` : '-'}
				</div>
				<div
					class="mt-0.5 text-[12px] font-medium tabular-nums {btcChange24h >= 0
						? 'text-[#30d158]'
						: 'text-[#ff453a]'}"
				>
					{btcChange24h >= 0 ? '+' : ''}{btcChange24h.toFixed(2)}% 24j
				</div>
			</button>
		</div>

		<!-- Squarified Treemap Container -->
		<div
			class="overflow-hidden rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-3.5 sm:p-4"
		>
			<!-- Control Bar -->
			<div class="mb-3 flex flex-wrap items-center justify-between gap-2.5">
				<div class="flex flex-wrap items-center gap-2">
					<!-- Timeframe -->
					<div class="flex items-center rounded-xl bg-[#141416] p-1 text-[12px]">
						{#each [{ id: '1h', label: '1j' }, { id: '24h', label: '24j' }, { id: '7d', label: '7h' }] as const as opt (opt.id)}
							<button
								type="button"
								onclick={() => (heatmapTf = opt.id)}
								class="cursor-pointer rounded-lg px-2.5 py-1 font-medium transition-colors {heatmapTf ===
								opt.id
									? 'bg-[#30d158] font-semibold text-black'
									: 'text-[#98989d] hover:text-white'}"
							>
								{opt.label}
							</button>
						{/each}
					</div>

					<!-- Size Metric -->
					<div class="flex items-center rounded-xl bg-[#141416] p-1 text-[12px]">
						{#each [{ id: 'marketCap', label: 'Market cap' }, { id: 'volume', label: 'Volume' }] as const as opt (opt.id)}
							<button
								type="button"
								onclick={() => (heatmapMetric = opt.id)}
								class="cursor-pointer rounded-lg px-2.5 py-1 font-medium transition-colors {heatmapMetric ===
								opt.id
									? 'bg-[#30d158] font-semibold text-black'
									: 'text-[#98989d] hover:text-white'}"
							>
								{opt.label}
							</button>
						{/each}
					</div>

					<!-- Subset -->
					<div class="flex items-center rounded-xl bg-[#141416] p-1 text-[12px]">
						{#each [{ id: 'top100', label: 'Top 100' }, { id: 'top50', label: 'Top 50' }, { id: 'noBtcEth', label: 'Tanpa BTC/ETH' }] as const as opt (opt.id)}
							<button
								type="button"
								onclick={() => (heatmapSubset = opt.id)}
								class="cursor-pointer rounded-lg px-2.5 py-1 font-medium transition-colors {heatmapSubset ===
								opt.id
									? 'bg-[#2c2c2e] font-semibold text-white'
									: 'text-[#98989d] hover:text-white'}"
							>
								{opt.label}
							</button>
						{/each}
					</div>
				</div>

				<div class="flex items-center gap-2 text-[12px] font-medium tabular-nums">
					<span class="text-[#30d158]">▲ {heatmapBreadth.up} naik</span>
					<span class="text-[#636366]">·</span>
					<span class="text-[#ff453a]">▼ {heatmapBreadth.down} turun</span>
				</div>
			</div>

			<!-- Thin Breadth Line -->
			<div class="mb-2.5 flex h-1 w-full overflow-hidden rounded-full bg-[#141416]">
				<div class="h-full bg-[#30d158]" style="width: {heatmapBreadth.upPct}%"></div>
				<div class="h-full bg-[#ff453a]" style="width: {100 - heatmapBreadth.upPct}%"></div>
			</div>

			<!-- Treemap Canvas -->
			{#if loadingOverview && treemapRects.length === 0}
				<div
					class="flex h-[480px] items-center justify-center rounded-2xl bg-[#141416] text-[13px] text-[#8e8e93]"
				>
					Memuat peta market cap...
				</div>
			{:else if treemapRects.length === 0}
				<div
					class="flex h-[320px] items-center justify-center rounded-2xl bg-[#141416] text-[13px] text-[#8e8e93]"
				>
					Data heatmap belum tersedia saat ini.
				</div>
			{:else}
				<div
					class="relative h-[460px] w-full overflow-hidden rounded-xl bg-[#141416] sm:h-[560px] lg:h-[620px]"
					onmouseleave={() => (hoveredCoin = null)}
					role="group"
					aria-label="Heatmap market cap crypto"
				>
					{#each treemapRects as rect (rect.item.id)}
						{@const ch = getCoinChange(rect.item, heatmapTf)}
						{@const area = rect.w * rect.h}
						{@const isGiant = rect.w >= 18 && rect.h >= 34}
						{@const isLarge = area >= 100 && rect.w >= 10 && rect.h >= 16}
						{@const isMed = area >= 36 && rect.w >= 6 && rect.h >= 10}
						{@const isSmall = area >= 14 && rect.w >= 4 && rect.h >= 6}
						<button
							type="button"
							onclick={() => openSymbol(rect.item.symbol)}
							onmouseenter={() => (hoveredCoin = rect.item)}
							title="{rect.item.name} ({rect.item.symbol}) · ${formatPrice(
								rect.item.price
							)} · {ch >= 0 ? '+' : ''}{ch.toFixed(2)}% ({heatmapTf})"
							class="absolute flex cursor-pointer flex-col items-center justify-center overflow-hidden rounded-[6px] border border-black/35 p-1 text-center text-white transition-all hover:z-10 hover:brightness-115 focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
							style="left: {rect.x}%; top: {rect.y}%; width: {rect.w}%; height: {rect.h}%; {heatmapTileBg(
								ch
							)}"
						>
							{#if isGiant}
								{#if rect.item.image}
									<img
										src={rect.item.image}
										alt=""
										loading="lazy"
										class="mb-2 h-11 w-11 rounded-full bg-black/15 object-contain"
									/>
								{/if}
								<span class="text-[28px] leading-none font-bold tracking-tight sm:text-[36px]">
									{rect.item.symbol}
								</span>
								<span class="mt-1.5 text-[18px] font-semibold tabular-nums sm:text-[22px]">
									{ch >= 0 ? '+' : ''}{ch.toFixed(2)}%
								</span>
								<span class="mt-0.5 text-[13px] tabular-nums opacity-85 sm:text-[14px]">
									${formatPrice(rect.item.price)}
								</span>
							{:else if isLarge}
								{#if rect.item.image}
									<img
										src={rect.item.image}
										alt=""
										loading="lazy"
										class="mb-1.5 h-7 w-7 rounded-full bg-black/15 object-contain"
									/>
								{/if}
								<span class="text-[16px] leading-tight font-bold tracking-tight sm:text-[20px]">
									{rect.item.symbol}
								</span>
								<span class="mt-0.5 text-[13px] font-semibold tabular-nums">
									{ch >= 0 ? '+' : ''}{ch.toFixed(2)}%
								</span>
								<span class="text-[11px] tabular-nums opacity-80">
									${formatPrice(rect.item.price)}
								</span>
							{:else if isMed}
								<span class="truncate text-[11px] leading-tight font-bold sm:text-[13px]">
									{rect.item.symbol}
								</span>
								<span class="text-[10px] font-medium tabular-nums sm:text-[11px]">
									{ch >= 0 ? '+' : ''}{ch.toFixed(2)}%
								</span>
							{:else if isSmall}
								<span class="truncate text-[9px] leading-none font-bold">
									{rect.item.symbol}
								</span>
								<span class="mt-0.5 text-[8px] leading-none tabular-nums opacity-85">
									{ch >= 0 ? '+' : ''}{ch.toFixed(1)}%
								</span>
							{/if}
						</button>
					{/each}
				</div>
			{/if}

			<!-- Footer / Hover Readout -->
			<div
				class="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8e8e93]"
			>
				{#if hoveredCoin}
					<div class="flex flex-wrap items-center gap-3 text-[#f5f5f7] tabular-nums">
						<span class="font-semibold text-white">{hoveredCoin.name} ({hoveredCoin.symbol})</span>
						<span>${formatPrice(hoveredCoin.price)}</span>
						<span>MCap {formatCompactUsd(hoveredCoin.marketCap)}</span>
						<span>Vol {formatCompactUsd(hoveredCoin.volume24h)}</span>
						<span class={hoveredCoin.change24h >= 0 ? 'text-[#30d158]' : 'text-[#ff453a]'}>
							24j {hoveredCoin.change24h >= 0 ? '+' : ''}{hoveredCoin.change24h}%
						</span>
					</div>
				{:else}
					<span>
						Ukuran kotak ≈ {heatmapMetric === 'marketCap' ? 'market cap' : 'volume 24j'} (diskalakan agar
						altcoin terlihat) · warna = perubahan harga · klik koin untuk buka chart
					</span>
				{/if}

				<div class="flex items-center gap-2 tabular-nums">
					<span>-8%</span>
					<div
						class="h-2 w-24 rounded-full"
						style="background: linear-gradient(90deg, rgba(255,69,58,0.78) 0%, #242426 50%, rgba(48,209,88,0.78) 100%);"
					></div>
					<span>+8%</span>
				</div>
			</div>
		</div>
	</section>

	<!-- 4. TOP GAINER & LOSER (3 Columns) -->
	<section class="flex flex-col gap-3.5">
		<div class="flex flex-wrap items-end justify-between gap-3 px-1">
			<div class="flex flex-wrap items-center gap-3">
				<h2 class="text-[22px] font-bold tracking-tight text-white">Top Gainer & Loser</h2>

				<div class="flex items-center gap-1.5 text-[12px]">
					<span class="text-[#8e8e93]">Volume min. 24j:</span>
					<div class="flex items-center rounded-xl bg-[#1c1c1e] p-1">
						{#each [{ val: 1_000_000, label: '$1M' }, { val: 10_000_000, label: '$10M' }, { val: 50_000_000, label: '$50M' }] as const as opt (opt.val)}
							<button
								type="button"
								onclick={() => (minVolume = opt.val)}
								class="cursor-pointer rounded-lg px-2.5 py-1 font-medium tabular-nums transition-colors {minVolume ===
								opt.val
									? 'bg-[#30d158] font-semibold text-black'
									: 'text-[#98989d] hover:text-white'}"
							>
								{opt.label}
							</button>
						{/each}
					</div>
				</div>
			</div>

			<div class="text-[12px] text-[#8e8e93] tabular-nums">
				Update {formatUpdatedAt(updatedAt)}
			</div>
		</div>

		<div class="grid grid-cols-1 gap-4 lg:grid-cols-3">
			<!-- Top Gainer -->
			<div class="rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-4">
				<div class="mb-2 flex items-center gap-2 px-1">
					<TrendingUp class="h-4 w-4 text-[#30d158]" aria-hidden="true" />
					<h3 class="text-[14px] font-semibold text-[#30d158]">Top Gainer</h3>
				</div>

				{#if topGainers.length === 0}
					<div class="py-10 text-center text-[12px] text-[#8e8e93]">
						Tidak ada pair memenuhi filter volume.
					</div>
				{:else}
					<div class="flex flex-col divide-y divide-white/[0.05]">
						{#each topGainers as coin, idx (coin.symbol)}
							{@const barW = Math.max(
								8,
								Math.round((Math.max(coin.priceChangePercent24h, 0) / maxGain) * 100)
							)}
							<button
								type="button"
								onclick={() => openSymbol(coin.symbol)}
								class="relative flex cursor-pointer items-center justify-between gap-2 overflow-hidden px-1 py-2.5 text-left transition-colors hover:bg-white/[0.03]"
							>
								<div class="flex items-center gap-2.5">
									<span class="w-4 text-[11px] text-[#636366] tabular-nums">{idx + 1}</span>
									<div>
										<div class="text-[13px] font-semibold text-white">
											{coin.baseCoin}<span class="font-normal text-[#8e8e93]">/USDT</span>
										</div>
										<div class="text-[11px] text-[#8e8e93] tabular-nums">
											Vol {formatCompactUsd(coin.turnover24h)}
										</div>
									</div>
								</div>

								<div
									class="relative flex min-w-[116px] flex-col items-end rounded-lg px-2 py-1 tabular-nums"
								>
									<div
										class="pointer-events-none absolute inset-y-0 right-0 rounded-lg bg-[#30d158]/16"
										style="width: {barW}%"
									></div>
									<span class="relative text-[13px] font-medium text-[#f5f5f7]">
										{formatPrice(coin.price)}
									</span>
									<span class="relative text-[11px] font-semibold text-[#30d158]">
										+{coin.priceChangePercent24h.toFixed(2)}%
									</span>
								</div>
							</button>
						{/each}
					</div>
				{/if}
			</div>

			<!-- Top Loser -->
			<div class="rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-4">
				<div class="mb-2 flex items-center gap-2 px-1">
					<TrendingDown class="h-4 w-4 text-[#ff453a]" aria-hidden="true" />
					<h3 class="text-[14px] font-semibold text-[#ff453a]">Top Loser</h3>
				</div>

				{#if topLosers.length === 0}
					<div class="py-10 text-center text-[12px] text-[#8e8e93]">
						Tidak ada pair memenuhi filter volume.
					</div>
				{:else}
					<div class="flex flex-col divide-y divide-white/[0.05]">
						{#each topLosers as coin, idx (coin.symbol)}
							{@const barW = Math.max(
								8,
								Math.round((Math.abs(coin.priceChangePercent24h) / maxLoss) * 100)
							)}
							<button
								type="button"
								onclick={() => openSymbol(coin.symbol)}
								class="relative flex cursor-pointer items-center justify-between gap-2 overflow-hidden px-1 py-2.5 text-left transition-colors hover:bg-white/[0.03]"
							>
								<div class="flex items-center gap-2.5">
									<span class="w-4 text-[11px] text-[#636366] tabular-nums">{idx + 1}</span>
									<div>
										<div class="text-[13px] font-semibold text-white">
											{coin.baseCoin}<span class="font-normal text-[#8e8e93]">/USDT</span>
										</div>
										<div class="text-[11px] text-[#8e8e93] tabular-nums">
											Vol {formatCompactUsd(coin.turnover24h)}
										</div>
									</div>
								</div>

								<div
									class="relative flex min-w-[116px] flex-col items-end rounded-lg px-2 py-1 tabular-nums"
								>
									<div
										class="pointer-events-none absolute inset-y-0 right-0 rounded-lg bg-[#ff453a]/16"
										style="width: {barW}%"
									></div>
									<span class="relative text-[13px] font-medium text-[#f5f5f7]">
										{formatPrice(coin.price)}
									</span>
									<span class="relative text-[11px] font-semibold text-[#ff453a]">
										{coin.priceChangePercent24h.toFixed(2)}%
									</span>
								</div>
							</button>
						{/each}
					</div>
				{/if}
			</div>

			<!-- Volume Tertinggi -->
			<div class="rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-4">
				<div class="mb-2 flex items-center gap-2 px-1">
					<Flame class="h-4 w-4 text-[#ffd60a]" aria-hidden="true" />
					<h3 class="text-[14px] font-semibold text-[#f5f5f7]">Volume Tertinggi</h3>
				</div>

				{#if topVolume.length === 0}
					<div class="py-10 text-center text-[12px] text-[#8e8e93]">
						Tidak ada pair memenuhi filter volume.
					</div>
				{:else}
					<div class="flex flex-col divide-y divide-white/[0.05]">
						{#each topVolume as coin, idx (coin.symbol)}
							{@const up = coin.priceChangePercent24h >= 0}
							<button
								type="button"
								onclick={() => openSymbol(coin.symbol)}
								class="flex cursor-pointer items-center justify-between gap-2 px-1 py-2.5 text-left transition-colors hover:bg-white/[0.03]"
							>
								<div class="flex items-center gap-2.5">
									<span class="w-4 text-[11px] text-[#636366] tabular-nums">{idx + 1}</span>
									<div>
										<div class="text-[13px] font-semibold text-white">
											{coin.baseCoin}<span class="font-normal text-[#8e8e93]">/USDT</span>
										</div>
										<div class="text-[11px] text-[#8e8e93] tabular-nums">
											Vol {formatCompactUsd(coin.turnover24h)}
										</div>
									</div>
								</div>

								<div class="flex flex-col items-end px-2 py-1 tabular-nums">
									<span class="text-[13px] font-medium text-[#f5f5f7]">
										{formatPrice(coin.price)}
									</span>
									<span
										class="text-[11px] font-semibold {up ? 'text-[#30d158]' : 'text-[#ff453a]'}"
									>
										{up ? '+' : ''}{coin.priceChangePercent24h.toFixed(2)}%
									</span>
								</div>
							</button>
						{/each}
					</div>
				{/if}
			</div>
		</div>

		<p class="px-1 text-[11px] text-[#8e8e93]">
			Data {EXCHANGE_META[activeExchange].label} pair USDT, 24 jam bergulir · tanpa stablecoin · update
			otomatis tiap 30 detik · klik koin untuk buka chart
		</p>
	</section>
</div>
