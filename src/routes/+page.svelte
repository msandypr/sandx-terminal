<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { marketStore } from '$lib/stores/market.svelte';
	import { EXCHANGE_META, isGoldSymbol } from '$lib/types/market';
	import { getWorldMarketStatus } from '$lib/analysis/session';
	import { formatPrice } from '$lib/utils';
	import {
		CandlestickChart,
		Activity,
		Coins,
		RadioTower,
		History,
		BookOpen,
		ArrowUpRight,
		Clock,
		TrendingUp,
		TrendingDown,
		RefreshCw
	} from 'lucide-svelte';

	type TickerCard = {
		symbol: string;
		baseCoin: string;
		label: string;
		price: number;
		priceChangePercent24h: number;
		turnover24h: number;
	};

	const FEATURED_SYMBOLS: { symbol: string; label: string }[] = [
		{ symbol: 'BTCUSDT', label: 'Bitcoin' },
		{ symbol: 'ETHUSDT', label: 'Ethereum' },
		{ symbol: 'SOLUSDT', label: 'Solana' },
		{ symbol: 'PAXGUSDT', label: 'Gold (PAXG)' }
	];

	let activeExchangeLabel = $state('Binance · Spot');

	let tickers = $state<TickerCard[]>([]);
	let loadingTickers = $state(false);
	let tickerError = $state<string | null>(null);
	let nowMs = $state(Date.now());
	let clockTimer: ReturnType<typeof setInterval> | null = null;
	let fetchController: AbortController | null = null;

	let worldStatus = $derived(getWorldMarketStatus(nowMs));
	let signal = $derived(marketStore.signal);

	let wibDateLong = $derived(
		new Date(nowMs).toLocaleDateString('id-ID', {
			timeZone: 'Asia/Jakarta',
			weekday: 'long',
			day: 'numeric',
			month: 'long',
			year: 'numeric'
		})
	);

	function formatCompactUsd(val: number): string {
		if (val >= 1e9) return `$${(val / 1e9).toFixed(2)}B`;
		if (val >= 1e6) return `$${(val / 1e6).toFixed(1)}M`;
		if (val >= 1e3) return `$${(val / 1e3).toFixed(0)}K`;
		return `$${val.toFixed(0)}`;
	}

	async function loadPulse() {
		fetchController?.abort();
		const controller = new AbortController();
		fetchController = controller;
		loadingTickers = true;
		tickerError = null;
		try {
			const res = await fetch('/api/market/symbols?exchange=binance_spot', {
				signal: controller.signal
			});
			const data = await res.json();
			if (controller.signal.aborted) return;
			if (!data.success || !Array.isArray(data.symbols)) {
				throw new Error(data.error || 'Gagal memuat harga pasar');
			}
			if (data.exchange && data.exchange in EXCHANGE_META) {
				activeExchangeLabel = EXCHANGE_META[data.exchange as keyof typeof EXCHANGE_META].label;
			}
			const list: TickerCard[] = [];
			for (const f of FEATURED_SYMBOLS) {
				const found = data.symbols.find((item: { symbol: string }) => item.symbol === f.symbol);
				if (found) {
					list.push({ ...found, label: f.label });
				}
			}
			tickers = list;
		} catch (err: unknown) {
			if (err instanceof DOMException && err.name === 'AbortError') return;
			tickerError = err instanceof Error ? err.message : 'Gagal memuat ringkasan pasar';
		} finally {
			if (!controller.signal.aborted) {
				loadingTickers = false;
			}
		}
	}

	function openSymbol(sym: string) {
		if (isGoldSymbol(sym)) {
			marketStore.setSymbol(
				sym,
				marketStore.timeframe,
				sym === 'XAUUSDT' ? 'binance_perp' : 'binance_spot'
			);
			goto(resolve('/gold'));
		} else {
			marketStore.setSymbol(sym);
			goto(resolve('/chart'));
		}
	}

	onMount(() => {
		clockTimer = setInterval(() => {
			nowMs = Date.now();
		}, 1000);
		loadPulse();
	});

	onDestroy(() => {
		if (clockTimer) clearInterval(clockTimer);
		fetchController?.abort();
	});
</script>

<svelte:head>
	<title>Dashboard · SANDX Terminal</title>
</svelte:head>

<div class="mx-auto flex max-w-[1600px] flex-col gap-4 pb-8">
	<!-- Hero Header -->
	<section
		class="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#1c1c1e] px-5 py-4"
	>
		<div class="flex flex-col gap-1">
			<div class="flex items-center gap-2 text-[11px] font-medium text-[#8e8e93]">
				<span>{wibDateLong}</span>
				<span>·</span>
				<span class="text-[#d1d1d6]">{worldStatus.statusLabel}</span>
			</div>
			<h1 class="text-[22px] font-bold tracking-tight text-white">SANDX Terminal</h1>
			<p class="text-[13px] text-[#98989d]">
				Pantau pasar crypto dan emas, sinyal kuantitatif, serta sesi global dalam satu tempat.
			</p>
		</div>

		<div class="flex flex-wrap items-center gap-2">
			<a
				href={resolve('/chart')}
				class="flex items-center gap-1.5 rounded-xl bg-[#0a84ff] px-3.5 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#0071e3] focus-visible:ring-2 focus-visible:ring-[#0a84ff] focus-visible:outline-none"
			>
				<CandlestickChart class="h-4 w-4" aria-hidden="true" />
				<span>Crypto Chart</span>
			</a>
			<a
				href={resolve('/gold')}
				class="flex items-center gap-1.5 rounded-xl bg-[#ffd60a]/15 px-3.5 py-2 text-[13px] font-semibold text-[#ffd60a] transition-colors hover:bg-[#ffd60a]/25 focus-visible:ring-2 focus-visible:ring-[#ffd60a] focus-visible:outline-none"
			>
				<Coins class="h-4 w-4" aria-hidden="true" />
				<span>Gold Chart</span>
			</a>
			<a
				href={resolve('/signals')}
				class="flex items-center gap-1.5 rounded-xl bg-[#2c2c2e] px-3.5 py-2 text-[13px] font-medium text-[#f5f5f7] transition-colors hover:bg-[#3a3a3c] focus-visible:ring-2 focus-visible:ring-[#0a84ff] focus-visible:outline-none"
			>
				<Activity class="h-4 w-4" aria-hidden="true" />
				<span>Crypto Signal</span>
			</a>
		</div>
	</section>

	<!-- Market Pulse -->
	<section class="flex flex-col gap-2.5">
		<div class="flex items-center justify-between px-1">
			<h2 class="text-[13px] font-semibold tracking-tight text-[#d1d1d6]">Market Pulse</h2>
			<button
				type="button"
				onclick={loadPulse}
				disabled={loadingTickers}
				class="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium text-[#98989d] transition-colors hover:bg-white/[0.06] hover:text-white disabled:opacity-50"
			>
				<RefreshCw class="h-3 w-3 {loadingTickers ? 'animate-spin' : ''}" aria-hidden="true" />
				<span>Perbarui</span>
			</button>
		</div>

		{#if tickerError && tickers.length === 0}
			<div
				class="rounded-2xl border border-white/[0.08] bg-[#1c1c1e] px-4 py-6 text-center text-[13px] text-[#98989d]"
			>
				{tickerError}
			</div>
		{:else if loadingTickers && tickers.length === 0}
			<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
				{#each FEATURED_SYMBOLS as f (f.symbol)}
					<div
						class="h-[108px] animate-pulse rounded-2xl border border-white/[0.08] bg-[#1c1c1e] p-4"
					></div>
				{/each}
			</div>
		{:else}
			<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
				{#each tickers as item (item.symbol)}
					{@const up = item.priceChangePercent24h >= 0}
					{@const gold = isGoldSymbol(item.symbol)}
					<button
						type="button"
						onclick={() => openSymbol(item.symbol)}
						class="group flex flex-col gap-2 rounded-2xl border border-white/[0.08] bg-[#1c1c1e] p-4 text-left transition-colors hover:border-white/[0.16] hover:bg-[#232326] focus-visible:ring-2 focus-visible:ring-[#0a84ff] focus-visible:outline-none"
					>
						<div class="flex items-center justify-between">
							<div class="flex items-center gap-2">
								<span
									class="inline-block h-2.5 w-1 rounded-full {gold
										? 'bg-[#ffd60a]'
										: 'bg-[#0a84ff]'}"
								></span>
								<span class="text-[13px] font-semibold text-white">{item.label}</span>
								<span class="text-[11px] text-[#8e8e93]">{item.baseCoin}</span>
							</div>
							<ArrowUpRight
								class="h-3.5 w-3.5 text-[#8e8e93] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-white"
								aria-hidden="true"
							/>
						</div>

						<div class="flex items-baseline justify-between gap-2">
							<span class="text-[20px] font-bold tracking-tight text-white tabular-nums">
								${formatPrice(item.price)}
							</span>
							<span
								class="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums {up
									? 'bg-[#30d158]/15 text-[#30d158]'
									: 'bg-[#ff453a]/15 text-[#ff453a]'}"
							>
								{#if up}
									<TrendingUp class="h-3 w-3" aria-hidden="true" />
								{:else}
									<TrendingDown class="h-3 w-3" aria-hidden="true" />
								{/if}
								{up ? '+' : ''}{item.priceChangePercent24h.toFixed(2)}%
							</span>
						</div>

						<div class="flex items-center justify-between text-[11px] text-[#8e8e93] tabular-nums">
							<span>Vol 24j {formatCompactUsd(item.turnover24h)}</span>
							<span>{activeExchangeLabel}</span>
						</div>
					</button>
				{/each}
			</div>
		{/if}
	</section>

	<!-- Signal Snapshot & Sessions -->
	<div class="grid grid-cols-1 gap-4 lg:grid-cols-12">
		<section
			class="flex flex-col justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#1c1c1e] p-5 lg:col-span-7"
		>
			<div class="flex items-start justify-between gap-3">
				<div>
					<div class="flex items-center gap-2 text-[11px] font-semibold text-[#8e8e93]">
						<Activity class="h-3.5 w-3.5 text-[#0a84ff]" aria-hidden="true" />
						<span>Sinyal Aktif</span>
					</div>
					<div class="mt-1.5 flex flex-wrap items-center gap-2">
						<span class="text-[18px] font-bold text-white">{marketStore.symbol}</span>
						<span
							class="rounded-md bg-[#2c2c2e] px-2 py-0.5 text-[11px] font-medium text-[#d1d1d6]"
						>
							{EXCHANGE_META[marketStore.exchange].label}
						</span>
						<span
							class="rounded-md bg-[#2c2c2e] px-2 py-0.5 text-[11px] font-medium text-[#d1d1d6]"
						>
							{marketStore.timeframe.toUpperCase()}
						</span>
					</div>
				</div>

				{#if signal}
					<span
						class="rounded-lg px-2.5 py-1 text-[12px] font-bold {signal.direction === 'LONG'
							? 'bg-[#30d158]/15 text-[#30d158]'
							: signal.direction === 'SHORT'
								? 'bg-[#ff453a]/15 text-[#ff453a]'
								: signal.direction === 'WAIT'
									? 'bg-[#ffd60a]/15 text-[#ffd60a]'
									: 'bg-[#2c2c2e] text-[#98989d]'}"
					>
						{signal.direction}
					</span>
				{/if}
			</div>

			{#if signal}
				<div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
					<div class="rounded-xl bg-[#141416] p-3">
						<div class="text-[11px] text-[#8e8e93]">Skor Kualitas</div>
						<div class="mt-1 text-[18px] font-bold text-white tabular-nums">
							{signal.score}<span class="text-[11px] font-normal text-[#8e8e93]">/100</span>
						</div>
					</div>
					<div class="rounded-xl bg-[#141416] p-3">
						<div class="text-[11px] text-[#8e8e93]">Probabilitas</div>
						<div class="mt-1 text-[18px] font-bold text-white tabular-nums">
							{signal.probability}%
						</div>
					</div>
					<div class="rounded-xl bg-[#141416] p-3">
						<div class="text-[11px] text-[#8e8e93]">Entry</div>
						<div class="mt-1 text-[15px] font-semibold text-[#64d2ff] tabular-nums">
							{signal.entry > 0 ? `$${formatPrice(signal.entry)}` : '---'}
						</div>
					</div>
					<div class="rounded-xl bg-[#141416] p-3">
						<div class="text-[11px] text-[#8e8e93]">Risk / Reward</div>
						<div class="mt-1 text-[15px] font-semibold text-white tabular-nums">
							1 : {signal.riskReward}
						</div>
					</div>
				</div>
				<p class="text-[12px] text-[#98989d]">{signal.strategy}</p>
			{:else}
				<div class="rounded-xl bg-[#141416] px-4 py-6 text-center text-[13px] text-[#8e8e93]">
					Memuat analisis sinyal {marketStore.symbol}...
				</div>
			{/if}

			<div class="flex items-center justify-end gap-2">
				<a
					href={resolve('/signals')}
					class="rounded-lg bg-[#2c2c2e] px-3 py-1.5 text-[12px] font-medium text-white transition-colors hover:bg-[#3a3a3c]"
				>
					Detail Signal
				</a>
				<a
					href={resolve(isGoldSymbol(marketStore.symbol) ? '/gold' : '/chart')}
					class="rounded-lg bg-[#0a84ff]/15 px-3 py-1.5 text-[12px] font-semibold text-[#64d2ff] transition-colors hover:bg-[#0a84ff]/25"
				>
					Buka Chart
				</a>
			</div>
		</section>

		<section
			class="flex flex-col gap-3.5 rounded-2xl border border-white/[0.08] bg-[#1c1c1e] p-5 lg:col-span-5"
		>
			<div class="flex items-center justify-between">
				<div class="flex items-center gap-2 text-[11px] font-semibold text-[#8e8e93]">
					<Clock class="h-3.5 w-3.5 text-[#98989d]" aria-hidden="true" />
					<span>Sesi Pasar Global</span>
				</div>
				<span class="text-[11px] font-medium text-[#d1d1d6]">{worldStatus.statusLabel}</span>
			</div>

			<div class="flex flex-col gap-2">
				{#each worldStatus.markets as m (m.name)}
					<div class="flex items-center justify-between rounded-xl bg-[#141416] px-3.5 py-2.5">
						<div class="flex items-center gap-2.5">
							<span
								class="inline-block h-4 w-1 rounded-full"
								style="background-color: {m.isOpen ? m.color : '#3a3a3c'}"
							></span>
							<span class="text-[13px] font-medium {m.isOpen ? 'text-white' : 'text-[#8e8e93]'}">
								{m.name}
							</span>
						</div>
						<span
							class="rounded-md px-2 py-0.5 text-[10px] font-semibold"
							style={m.isOpen
								? `background-color: ${m.color}22; color: ${m.color}`
								: 'background-color: rgba(255,255,255,0.05); color: #8e8e93'}
						>
							{m.isOpen ? 'Buka' : 'Tutup'}
						</span>
					</div>
				{/each}
			</div>
		</section>
	</div>

	<!-- Alat & Riset Shortcuts -->
	<section class="flex flex-col gap-2.5">
		<h2 class="px-1 text-[13px] font-semibold tracking-tight text-[#d1d1d6]">Alat & Riset</h2>
		<div class="grid grid-cols-1 gap-3 md:grid-cols-3">
			<a
				href={resolve('/scanner')}
				class="group flex items-start gap-3 rounded-2xl border border-white/[0.08] bg-[#1c1c1e] p-4 transition-colors hover:border-white/[0.16] hover:bg-[#232326]"
			>
				<div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#30d158]/15">
					<RadioTower class="h-4 w-4 text-[#30d158]" aria-hidden="true" />
				</div>
				<div class="min-w-0">
					<div class="text-[14px] font-semibold text-white">Scanner</div>
					<p class="mt-0.5 text-[12px] text-[#98989d]">
						Pindai 35 coin teratas secara real-time berdasarkan skor sinyal dan momentum.
					</p>
				</div>
			</a>

			<a
				href={resolve('/backtest')}
				class="group flex items-start gap-3 rounded-2xl border border-white/[0.08] bg-[#1c1c1e] p-4 transition-colors hover:border-white/[0.16] hover:bg-[#232326]"
			>
				<div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0a84ff]/15">
					<History class="h-4 w-4 text-[#0a84ff]" aria-hidden="true" />
				</div>
				<div class="min-w-0">
					<div class="text-[14px] font-semibold text-white">Backtest</div>
					<p class="mt-0.5 text-[12px] text-[#98989d]">
						Simulasi strategi historis, kurva equity, win rate, dan drawdown per pair.
					</p>
				</div>
			</a>

			<a
				href={resolve('/guide')}
				class="group flex items-start gap-3 rounded-2xl border border-white/[0.08] bg-[#1c1c1e] p-4 transition-colors hover:border-white/[0.16] hover:bg-[#232326]"
			>
				<div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#bf5af2]/15">
					<BookOpen class="h-4 w-4 text-[#bf5af2]" aria-hidden="true" />
				</div>
				<div class="min-w-0">
					<div class="text-[14px] font-semibold text-white">Panduan</div>
					<p class="mt-0.5 text-[12px] text-[#98989d]">
						Metodologi sinyal kuantitatif, Smart Money Concepts, dan manajemen risiko.
					</p>
				</div>
			</a>
		</div>
	</section>
</div>
