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
		Play,
		RefreshCw,
		ShieldAlert,
		Download,
		ArrowRightLeft,
		ChevronRight
	} from 'lucide-svelte';

	type BacktestTrade = {
		id: string;
		tradeNum: number;
		entryTime: number;
		exitTime: number;
		direction: 'LONG' | 'SHORT';
		entryPrice: number;
		exitPrice: number;
		stopLoss: number;
		takeProfit: number;
		riskReward: number;
		rMultiple: number;
		pnlPercent: number;
		holdingBars: number;
		status: 'WIN' | 'LOSS' | 'TIMEOUT';
		score: number;
		strategy: string;
	};

	type EquityPoint = {
		timestamp: number;
		equityR: number;
		drawdownR: number;
		pnlPercent: number;
		tradeNum: number;
		status?: 'WIN' | 'LOSS' | 'TIMEOUT';
	};

	type BreakdownStats = {
		label: string;
		trades: number;
		wins: number;
		winRate: number;
		totalR: number;
	};

	type BacktestResult = {
		symbol: string;
		timeframe: Timeframe;
		exchange: ExchangeId;
		fallbackFrom: ExchangeId | null;
		feeRatePercent: number;
		maxHoldingBars: number;
		minRiskReward: number;
		warmupBars: number;
		period: {
			start: number;
			end: number;
			totalCandles: number;
		};
		summary: {
			totalTrades: number;
			wins: number;
			losses: number;
			timeouts: number;
			winRate: number;
			profitFactor: number;
			totalR: number;
			maxDrawdownR: number;
			expectancyR: number;
			avgWinR: number;
			avgLossR: number;
			maxConsecutiveLosses: number;
			avgHoldingBars: number;
			buyHoldReturnPercent: number;
		};
		byDirection: BreakdownStats[];
		byStrategy: BreakdownStats[];
		equityCurve: EquityPoint[];
		trades: BacktestTrade[];
	};

	let symbol = $state(marketStore.symbol || 'BTCUSDT');
	let exchange = $state<ExchangeId>(marketStore.exchange);
	let timeframe = $state<Timeframe>('1h');
	let candleCount = $state<number>(500);
	let minScore = $state<number>(70);
	let minRr = $state<number>(1.5);
	let maxHold = $state<number>(36);
	let feePct = $state<number>(0.08);

	let loading = $state(false);
	let error = $state<string | null>(null);
	let backtestData = $state<BacktestResult | null>(null);
	let hoveredIndex = $state<number | null>(null);

	const coinPresets: { symbol: string; label: string; exchange?: ExchangeId }[] = [
		{ symbol: 'BTCUSDT', label: 'BTC' },
		{ symbol: 'ETHUSDT', label: 'ETH' },
		{ symbol: 'SOLUSDT', label: 'SOL' },
		{ symbol: 'PAXGUSDT', label: 'PAXG', exchange: 'binance_spot' },
		{ symbol: 'XAUTUSDT', label: 'XAUT', exchange: 'binance_spot' },
		{ symbol: 'XAUUSDT', label: 'XAU', exchange: 'binance_perp' },
		{ symbol: 'DOGEUSDT', label: 'DOGE' },
		{ symbol: 'SUIUSDT', label: 'SUI' }
	];
	const backtestTimeframes: Timeframe[] = ['15m', '30m', '1h', '4h', '12h', '1d'];
	let fetchController: AbortController | null = null;

	onMount(() => {
		runSimulation();
	});

	onDestroy(() => {
		fetchController?.abort();
	});

	async function runSimulation() {
		fetchController?.abort();
		const controller = new AbortController();
		fetchController = controller;
		loading = true;
		error = null;
		hoveredIndex = null;
		const normalizedSymbol = symbol.trim().toUpperCase();
		symbol = normalizedSymbol;
		try {
			const params = new URLSearchParams({
				symbol: normalizedSymbol,
				timeframe,
				candles: String(candleCount),
				minScore: String(minScore),
				minRr: String(minRr),
				maxHold: String(maxHold),
				feePct: String(feePct),
				exchange
			});
			const res = await fetch(`/api/backtest?${params.toString()}`, {
				signal: controller.signal
			});
			const json = await res.json();
			if (controller.signal.aborted) return;
			if (json.success && json.data) {
				backtestData = json.data;
			} else {
				throw new Error(json.error || 'Backtest gagal dijalankan');
			}
		} catch (err: unknown) {
			if (err instanceof DOMException && err.name === 'AbortError') return;
			error = err instanceof Error ? err.message : 'Gagal menjalankan simulasi backtest';
		} finally {
			if (!controller.signal.aborted) {
				loading = false;
			}
		}
	}

	function openInChart(targetSymbol: string, targetTf: Timeframe, targetEx: ExchangeId) {
		marketStore.setSymbol(targetSymbol, targetTf, targetEx);
		goto(resolve(isGoldSymbol(targetSymbol) ? '/gold' : '/chart'));
	}

	function exportCsv() {
		if (!backtestData || backtestData.trades.length === 0) return;
		const header = [
			'No',
			'Entry Time',
			'Exit Time',
			'Direction',
			'Entry',
			'Stop Loss',
			'Take Profit',
			'Exit',
			'R-Multiple',
			'PnL %',
			'Holding Bars',
			'Status',
			'Score',
			'Strategy'
		];
		const escapeCell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
		const rows = [...backtestData.trades]
			.reverse()
			.map((t) =>
				[
					t.tradeNum,
					new Date(t.entryTime).toISOString(),
					new Date(t.exitTime).toISOString(),
					t.direction,
					t.entryPrice,
					t.stopLoss,
					t.takeProfit,
					t.exitPrice,
					t.rMultiple,
					t.pnlPercent,
					t.holdingBars,
					t.status,
					t.score,
					t.strategy
				]
					.map(escapeCell)
					.join(',')
			);
		const csv = [header.join(','), ...rows].join('\n');
		const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = `sandx-backtest-${backtestData.symbol}-${backtestData.timeframe}.csv`;
		document.body.appendChild(a);
		a.click();
		document.body.removeChild(a);
		URL.revokeObjectURL(url);
	}

	function formatDate(ts: number) {
		return new Date(ts).toLocaleDateString('id-ID', {
			day: '2-digit',
			month: 'short',
			hour: '2-digit',
			minute: '2-digit'
		});
	}

	function statusBadgeClass(status: BacktestTrade['status']): string {
		if (status === 'WIN') return 'bg-[#30d158]/15 text-[#30d158]';
		if (status === 'LOSS') return 'bg-[#ff453a]/15 text-[#ff453a]';
		return 'bg-[#ffd60a]/12 text-[#ffd60a]';
	}

	function statusDotColor(status?: 'WIN' | 'LOSS' | 'TIMEOUT'): string {
		if (status === 'WIN') return '#30d158';
		if (status === 'LOSS') return '#ff453a';
		return '#ffd60a';
	}

	// Equity & Drawdown SVG coordinates
	const EQ_W = 800;
	const EQ_H = 200;
	const EQ_PAD_X = 44;
	const EQ_PAD_Y = 20;
	const DD_H = 74;
	const DD_PAD_Y = 10;

	let equityChart = $derived.by(() => {
		if (!backtestData || backtestData.equityCurve.length < 2) return null;
		const curve = backtestData.equityCurve;
		const eqVals = curve.map((p) => p.equityR);
		const minVal = Math.min(...eqVals, 0);
		const maxVal = Math.max(...eqVals, 0);
		const range = maxVal - minVal === 0 ? 1 : maxVal - minVal;

		const ddVals = curve.map((p) => p.drawdownR);
		const minDd = Math.min(...ddVals, -0.5);

		const coords = curve.map((p, idx) => {
			const x = EQ_PAD_X + (idx / (curve.length - 1)) * (EQ_W - EQ_PAD_X - 16);
			const y = EQ_H - EQ_PAD_Y - ((p.equityR - minVal) / range) * (EQ_H - EQ_PAD_Y * 2);
			const ddY = DD_PAD_Y + (p.drawdownR / minDd) * (DD_H - DD_PAD_Y * 2);
			return { ...p, x, y, ddY };
		});

		const zeroY = EQ_H - EQ_PAD_Y - ((0 - minVal) / range) * (EQ_H - EQ_PAD_Y * 2);
		const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
		const ddPolyline = coords.map((c) => `${c.x.toFixed(1)},${c.ddY.toFixed(1)}`).join(' ');
		const firstX = coords[0].x.toFixed(1);
		const lastX = coords[coords.length - 1].x.toFixed(1);
		const ddArea = `${firstX},${DD_PAD_Y} ${ddPolyline} ${lastX},${DD_PAD_Y}`;

		return { coords, zeroY, minVal, maxVal, minDd, polyline, ddPolyline, ddArea };
	});

	let hoveredPoint = $derived(
		equityChart && hoveredIndex !== null ? (equityChart.coords[hoveredIndex] ?? null) : null
	);
</script>

<svelte:head>
	<title>Backtest Simulator · SANDX Terminal</title>
</svelte:head>

<div class="mx-auto flex max-w-7xl flex-col gap-4 pb-12">
	<!-- Calm Page Header -->
	<div class="flex flex-wrap items-end justify-between gap-3 px-1 pt-1">
		<div>
			<div class="flex flex-wrap items-center gap-2">
				<h1 class="text-[24px] font-bold tracking-tight text-white">Backtest Simulator</h1>
				{#if backtestData}
					<span
						class="rounded-full bg-[#1c1c1e] px-2.5 py-0.5 text-[12px] font-medium text-[#d1d1d6]"
					>
						{EXCHANGE_META[backtestData.exchange].label}
					</span>
					{#if backtestData.fallbackFrom}
						<span
							class="inline-flex items-center gap-1 rounded-full bg-[#ffd60a]/12 px-2.5 py-0.5 text-[11px] font-medium text-[#ffd60a]"
						>
							<ArrowRightLeft class="h-3 w-3" aria-hidden="true" />
							Fallback dari {EXCHANGE_META[backtestData.fallbackFrom].label}
						</span>
					{/if}
				{/if}
			</div>
			<p class="mt-0.5 text-[13px] text-[#8e8e93]">
				Simulasi historis tanpa lookahead bias dengan warm-up EMA 200, HTF 4x, dan biaya transaksi.
			</p>
		</div>

		<!-- Presets -->
		<div class="flex flex-wrap items-center gap-1.5">
			{#each coinPresets as preset (preset.symbol)}
				<button
					type="button"
					onclick={() => {
						symbol = preset.symbol;
						if (preset.exchange) exchange = preset.exchange;
						runSimulation();
					}}
					class="cursor-pointer rounded-full px-3 py-1 text-[12px] font-medium transition-colors {symbol ===
					preset.symbol
						? isGoldSymbol(preset.symbol)
							? 'btn-kumo-gold font-semibold'
							: 'btn-kumo font-semibold text-white'
						: 'bg-[#1c1c1e] text-[#98989d] hover:bg-[#2c2c2e] hover:text-white'}"
				>
					{preset.label}
				</button>
			{/each}
		</div>
	</div>

	<!-- Configuration Controls Card -->
	<div class="flex flex-col gap-3 rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-4">
		<div class="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
			<label class="flex flex-col gap-1">
				<span class="text-[11px] font-medium text-[#8e8e93]">Pair</span>
				<input
					type="text"
					bind:value={symbol}
					placeholder="BTCUSDT"
					class="w-full rounded-xl bg-[#141416] px-3 py-2 text-[13px] font-semibold text-white uppercase focus:ring-2 focus:ring-[#30d158] focus:outline-none"
				/>
			</label>

			<label class="flex flex-col gap-1 lg:col-span-2">
				<span class="text-[11px] font-medium text-[#8e8e93]">Exchange</span>
				<select
					bind:value={exchange}
					class="w-full cursor-pointer rounded-xl bg-[#141416] py-2 pr-8 pl-3 text-[13px] font-medium text-[#f5f5f7] focus:ring-2 focus:ring-[#30d158] focus:outline-none"
				>
					{#each VALID_EXCHANGES as ex (ex)}
						<option value={ex}>{EXCHANGE_META[ex].label}</option>
					{/each}
				</select>
			</label>

			<label class="flex flex-col gap-1">
				<span class="text-[11px] font-medium text-[#8e8e93]">Candle</span>
				<select
					bind:value={candleCount}
					class="w-full cursor-pointer rounded-xl bg-[#141416] py-2 pr-8 pl-3 text-[13px] font-medium text-[#f5f5f7] tabular-nums focus:ring-2 focus:ring-[#30d158] focus:outline-none"
				>
					{#each [300, 500, 1000] as const as count (count)}
						<option value={count}>{count}</option>
					{/each}
				</select>
			</label>

			<label class="flex flex-col gap-1">
				<span class="text-[11px] font-medium text-[#8e8e93]">Min skor</span>
				<select
					bind:value={minScore}
					class="w-full cursor-pointer rounded-xl bg-[#141416] py-2 pr-8 pl-3 text-[13px] font-medium text-[#f5f5f7] tabular-nums focus:ring-2 focus:ring-[#30d158] focus:outline-none"
				>
					{#each [65, 70, 75, 80] as const as s (s)}
						<option value={s}>≥ {s}</option>
					{/each}
				</select>
			</label>

			<label class="flex flex-col gap-1">
				<span class="text-[11px] font-medium text-[#8e8e93]">Min R:R</span>
				<select
					bind:value={minRr}
					class="w-full cursor-pointer rounded-xl bg-[#141416] py-2 pr-8 pl-3 text-[13px] font-medium text-[#f5f5f7] tabular-nums focus:ring-2 focus:ring-[#30d158] focus:outline-none"
				>
					{#each [1.0, 1.5, 2.0, 2.5] as const as r (r)}
						<option value={r}>{r.toFixed(1)}R</option>
					{/each}
				</select>
			</label>

			<label class="flex flex-col gap-1">
				<span class="text-[11px] font-medium text-[#8e8e93]">Max hold</span>
				<select
					bind:value={maxHold}
					class="w-full cursor-pointer rounded-xl bg-[#141416] py-2 pr-8 pl-3 text-[13px] font-medium text-[#f5f5f7] tabular-nums focus:ring-2 focus:ring-[#30d158] focus:outline-none"
				>
					{#each [24, 36, 48, 72] as const as bars (bars)}
						<option value={bars}>{bars} bar</option>
					{/each}
				</select>
			</label>

			<label class="flex flex-col gap-1">
				<span class="text-[11px] font-medium text-[#8e8e93]">Fee+slip</span>
				<select
					bind:value={feePct}
					class="w-full cursor-pointer rounded-xl bg-[#141416] py-2 pr-8 pl-3 text-[13px] font-medium text-[#f5f5f7] tabular-nums focus:ring-2 focus:ring-[#30d158] focus:outline-none"
				>
					{#each [0.04, 0.08, 0.12, 0.2] as const as fee (fee)}
						<option value={fee}>{fee}%</option>
					{/each}
				</select>
			</label>
		</div>

		<div class="flex flex-wrap items-center justify-between gap-3 pt-1">
			<div class="flex flex-wrap items-center gap-1 rounded-xl bg-[#141416] p-1">
				{#each backtestTimeframes as tf (tf)}
					<button
						type="button"
						onclick={() => (timeframe = tf)}
						class="min-w-[38px] cursor-pointer rounded-lg px-2.5 py-1 text-[12px] font-medium tabular-nums transition-colors {timeframe ===
						tf
							? 'btn-kumo text-white'
							: 'text-[#98989d] hover:text-white'}"
					>
						{tf.toUpperCase()}
					</button>
				{/each}
			</div>

			<button
				type="button"
				onclick={runSimulation}
				disabled={loading}
				class="btn-kumo inline-flex cursor-pointer items-center gap-2 px-5 py-2 text-[13px] font-semibold disabled:opacity-50"
			>
				{#if loading}
					<RefreshCw class="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
					<span>Menjalankan...</span>
				{:else}
					<Play class="h-3.5 w-3.5 fill-white" aria-hidden="true" />
					<span>Jalankan backtest</span>
				{/if}
			</button>
		</div>
	</div>

	{#if error}
		<div
			class="flex items-center justify-center gap-2 rounded-[20px] border border-[#ff453a]/25 bg-[#ff453a]/10 px-4 py-6 text-[13px] text-[#ff453a]"
		>
			<ShieldAlert class="h-4 w-4 shrink-0" aria-hidden="true" />
			<span>{error}</span>
		</div>
	{:else if backtestData}
		<!-- Primary KPI Grid -->
		<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
			<div class="rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-4">
				<div class="text-[12px] text-[#8e8e93]">Win rate</div>
				<div
					class="mt-1 text-[22px] font-semibold tabular-nums {backtestData.summary.winRate >= 50
						? 'text-[#30d158]'
						: 'text-white'}"
				>
					{backtestData.summary.winRate}%
				</div>
				<div class="mt-0.5 text-[11px] text-[#8e8e93] tabular-nums">
					{backtestData.summary.wins}W · {backtestData.summary.losses}L · {backtestData.summary
						.timeouts}T
				</div>
			</div>

			<div class="rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-4">
				<div class="text-[12px] text-[#8e8e93]">Profit factor</div>
				<div
					class="mt-1 text-[22px] font-semibold tabular-nums {backtestData.summary.profitFactor >=
					1.5
						? 'text-[#30d158]'
						: backtestData.summary.profitFactor >= 1.0
							? 'text-[#ffd60a]'
							: 'text-[#ff453a]'}"
				>
					{backtestData.summary.profitFactor}
				</div>
				<div class="mt-0.5 text-[11px] text-[#8e8e93]">Gross win / loss</div>
			</div>

			<div class="rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-4">
				<div class="text-[12px] text-[#8e8e93]">Total return</div>
				<div
					class="mt-1 text-[22px] font-semibold tabular-nums {backtestData.summary.totalR >= 0
						? 'text-[#30d158]'
						: 'text-[#ff453a]'}"
				>
					{backtestData.summary.totalR >= 0 ? '+' : ''}{backtestData.summary.totalR}R
				</div>
				<div class="mt-0.5 text-[11px] text-[#8e8e93] tabular-nums">
					{backtestData.summary.totalTrades} trade
				</div>
			</div>

			<div class="rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-4">
				<div class="text-[12px] text-[#8e8e93]">Max drawdown</div>
				<div class="mt-1 text-[22px] font-semibold text-[#ff453a] tabular-nums">
					-{backtestData.summary.maxDrawdownR}R
				</div>
				<div class="mt-0.5 text-[11px] text-[#8e8e93] tabular-nums">
					Loss beruntun {backtestData.summary.maxConsecutiveLosses}x
				</div>
			</div>

			<div class="rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-4">
				<div class="text-[12px] text-[#8e8e93]">Expectancy (EV)</div>
				<div
					class="mt-1 text-[22px] font-semibold tabular-nums {backtestData.summary.expectancyR >= 0
						? 'text-[#30d158]'
						: 'text-[#ff453a]'}"
				>
					{backtestData.summary.expectancyR >= 0 ? '+' : ''}{backtestData.summary.expectancyR}R
				</div>
				<div class="mt-0.5 text-[11px] text-[#8e8e93] tabular-nums">
					Avg +{backtestData.summary.avgWinR} / {backtestData.summary.avgLossR}R
				</div>
			</div>

			<div class="rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-4">
				<div class="text-[12px] text-[#8e8e93]">Buy & hold</div>
				<div
					class="mt-1 text-[22px] font-semibold tabular-nums {backtestData.summary
						.buyHoldReturnPercent >= 0
						? 'text-[#5ee580]'
						: 'text-[#ff453a]'}"
				>
					{backtestData.summary.buyHoldReturnPercent >= 0 ? '+' : ''}{backtestData.summary
						.buyHoldReturnPercent}%
				</div>
				<div class="mt-0.5 text-[11px] text-[#8e8e93] tabular-nums">
					Avg hold {backtestData.summary.avgHoldingBars} bar
				</div>
			</div>
		</div>

		<!-- Equity & Drawdown Curves -->
		<section class="rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-5">
			<div class="mb-3 flex flex-wrap items-baseline justify-between gap-2">
				<div>
					<h2 class="text-[15px] font-semibold text-white">Kurva ekuitas dan drawdown</h2>
					<p class="mt-0.5 text-[12px] text-[#8e8e93] tabular-nums">
						{formatDate(backtestData.period.start)} s/d {formatDate(backtestData.period.end)} · Warm-up
						{backtestData.warmupBars} bar · Fee {backtestData.feeRatePercent}%
					</p>
				</div>

				{#if hoveredPoint}
					<div
						class="flex flex-wrap items-center gap-3 rounded-full bg-[#141416] px-3 py-1 text-[12px] tabular-nums"
					>
						<span class="text-[#8e8e93]">
							{hoveredPoint.tradeNum === 0 ? 'Awal' : `Trade #${hoveredPoint.tradeNum}`}
						</span>
						<span class="text-[#d1d1d6]">{formatDate(hoveredPoint.timestamp)}</span>
						{#if hoveredPoint.status}
							<span
								class="rounded-full px-2 py-0.5 text-[11px] font-medium {statusBadgeClass(
									hoveredPoint.status
								)}"
							>
								{hoveredPoint.status}
							</span>
						{/if}
						<span
							class="font-semibold {hoveredPoint.equityR >= 0
								? 'text-[#30d158]'
								: 'text-[#ff453a]'}"
						>
							{hoveredPoint.equityR >= 0 ? '+' : ''}{hoveredPoint.equityR}R
						</span>
						<span class="text-[#ff453a]">DD {hoveredPoint.drawdownR}R</span>
					</div>
				{/if}
			</div>

			{#if equityChart}
				<div class="flex flex-col gap-2 rounded-2xl bg-[#141416] p-3">
					<!-- Equity Curve SVG -->
					<svg
						class="h-[200px] w-full"
						viewBox="0 0 {EQ_W} {EQ_H}"
						role="img"
						aria-label="Kurva ekuitas R-multiple"
						onmouseleave={() => (hoveredIndex = null)}
					>
						<line
							x1={EQ_PAD_X}
							y1={equityChart.zeroY}
							x2={EQ_W - 16}
							y2={equityChart.zeroY}
							stroke="rgba(255,255,255,0.16)"
							stroke-dasharray="4 4"
							stroke-width="1"
						/>

						<!-- Y-axis labels -->
						<text x="6" y={EQ_PAD_Y + 4} fill="#8e8e93" font-size="11" class="tabular-nums">
							{equityChart.maxVal.toFixed(1)}R
						</text>
						<text
							x="6"
							y={equityChart.zeroY + 4}
							fill="#8e8e93"
							font-size="11"
							class="tabular-nums"
						>
							0R
						</text>
						<text x="6" y={EQ_H - EQ_PAD_Y + 4} fill="#8e8e93" font-size="11" class="tabular-nums">
							{equityChart.minVal.toFixed(1)}R
						</text>

						<polyline
							fill="none"
							stroke={backtestData.summary.totalR >= 0 ? '#30d158' : '#ff453a'}
							stroke-width="2.2"
							stroke-linecap="round"
							stroke-linejoin="round"
							points={equityChart.polyline}
						/>

						{#if hoveredPoint}
							<line
								x1={hoveredPoint.x}
								y1={EQ_PAD_Y}
								x2={hoveredPoint.x}
								y2={EQ_H - EQ_PAD_Y}
								stroke="rgba(255,255,255,0.22)"
								stroke-dasharray="3 3"
								stroke-width="1"
							/>
						{/if}

						{#each equityChart.coords as pt, idx (pt.tradeNum)}
							{#if pt.tradeNum > 0}
								<circle
									cx={pt.x}
									cy={pt.y}
									r={hoveredIndex === idx ? 5 : 3}
									fill={statusDotColor(pt.status)}
									class="cursor-pointer transition-all"
									role="presentation"
									onmouseenter={() => (hoveredIndex = idx)}
								/>
							{/if}
							<!-- Wider hit area -->
							<circle
								cx={pt.x}
								cy={pt.y}
								r="10"
								fill="transparent"
								class="cursor-pointer"
								role="presentation"
								onmouseenter={() => (hoveredIndex = idx)}
							/>
						{/each}
					</svg>

					<!-- Drawdown Curve SVG -->
					<div class="border-t border-white/[0.06] pt-2">
						<div class="mb-1 flex items-center justify-between px-1 text-[11px] text-[#8e8e93]">
							<span>Drawdown dari puncak</span>
							<span class="text-[#ff453a] tabular-nums"
								>Terendah {equityChart.minDd.toFixed(2)}R</span
							>
						</div>
						<svg
							class="h-[74px] w-full"
							viewBox="0 0 {EQ_W} {DD_H}"
							role="img"
							aria-label="Kurva drawdown"
						>
							<line
								x1={EQ_PAD_X}
								y1={DD_PAD_Y}
								x2={EQ_W - 16}
								y2={DD_PAD_Y}
								stroke="rgba(255,255,255,0.1)"
								stroke-width="1"
							/>
							<polygon fill="rgba(255, 69, 58, 0.16)" points={equityChart.ddArea} />
							<polyline
								fill="none"
								stroke="#ff453a"
								stroke-width="1.5"
								points={equityChart.ddPolyline}
							/>
						</svg>
					</div>
				</div>
			{:else}
				<div class="rounded-2xl bg-[#141416] py-12 text-center text-[13px] text-[#8e8e93]">
					Belum ada trade yang memenuhi parameter saat ini.
				</div>
			{/if}
		</section>

		<!-- Breakdown Cards -->
		<section class="grid grid-cols-1 gap-4 lg:grid-cols-2">
			<div class="rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-5">
				<h2 class="text-[15px] font-semibold text-white">Per arah</h2>
				<div class="mt-3 divide-y divide-white/[0.06] rounded-2xl bg-[#141416] px-4">
					{#each backtestData.byDirection as row (row.label)}
						<div class="flex items-center justify-between py-3 text-[13px]">
							<div class="flex items-center gap-2.5">
								<span
									class="rounded-full px-2.5 py-0.5 text-[11px] font-semibold {row.label === 'LONG'
										? 'bg-[#30d158]/15 text-[#30d158]'
										: 'bg-[#ff453a]/15 text-[#ff453a]'}"
								>
									{row.label === 'LONG' ? 'Long' : 'Short'}
								</span>
								<span class="text-[#98989d] tabular-nums">{row.trades} trade</span>
							</div>
							<div class="flex items-center gap-4 tabular-nums">
								<span class="text-[#d1d1d6]">WR {row.winRate}%</span>
								<span
									class="min-w-[54px] text-right font-semibold {row.totalR >= 0
										? 'text-[#30d158]'
										: 'text-[#ff453a]'}"
								>
									{row.totalR >= 0 ? '+' : ''}{row.totalR}R
								</span>
							</div>
						</div>
					{/each}
				</div>
			</div>

			<div class="rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-5">
				<h2 class="text-[15px] font-semibold text-white">Per strategi</h2>
				{#if backtestData.byStrategy.length === 0}
					<p class="mt-3 rounded-2xl bg-[#141416] px-4 py-6 text-center text-[13px] text-[#8e8e93]">
						Belum ada strategi yang tereksekusi.
					</p>
				{:else}
					<div class="mt-3 divide-y divide-white/[0.06] rounded-2xl bg-[#141416] px-4">
						{#each backtestData.byStrategy as row (row.label)}
							<div class="flex items-center justify-between gap-2 py-3 text-[13px]">
								<div class="min-w-0">
									<div class="truncate font-medium text-white">{row.label}</div>
									<div class="text-[11px] text-[#8e8e93] tabular-nums">
										{row.trades} trade · WR {row.winRate}%
									</div>
								</div>
								<span
									class="shrink-0 font-semibold tabular-nums {row.totalR >= 0
										? 'text-[#30d158]'
										: 'text-[#ff453a]'}"
								>
									{row.totalR >= 0 ? '+' : ''}{row.totalR}R
								</span>
							</div>
						{/each}
					</div>
				{/if}
			</div>
		</section>

		<!-- Trade Log -->
		<section class="overflow-hidden rounded-[20px] border border-white/[0.06] bg-[#1c1c1e]">
			<div class="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
				<div>
					<h2 class="text-[15px] font-semibold text-white">
						Log trade simulasi ({backtestData.trades.length})
					</h2>
					<p class="text-[12px] text-[#8e8e93]">Klik baris untuk membuka pair di chart.</p>
				</div>

				<button
					type="button"
					onclick={exportCsv}
					disabled={backtestData.trades.length === 0}
					class="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#2c2c2e] px-3.5 py-1.5 text-[12px] font-medium text-white transition-colors hover:bg-[#3a3a3c] disabled:opacity-40"
				>
					<Download class="h-3.5 w-3.5" aria-hidden="true" />
					<span>Ekspor CSV</span>
				</button>
			</div>

			<div class="overflow-x-auto">
				<table class="w-full text-left text-[12px] text-[#f5f5f7]">
					<thead class="border-y border-white/[0.06] bg-[#141416] text-[11px] text-[#8e8e93]">
						<tr>
							<th class="px-3 py-2.5 text-center font-medium">#</th>
							<th class="px-3 py-2.5 font-medium">Waktu masuk</th>
							<th class="px-3 py-2.5 font-medium">Arah</th>
							<th class="px-3 py-2.5 font-medium">Entry</th>
							<th class="px-3 py-2.5 font-medium">SL</th>
							<th class="px-3 py-2.5 font-medium">TP</th>
							<th class="px-3 py-2.5 font-medium">Exit</th>
							<th class="px-3 py-2.5 text-center font-medium">Skor</th>
							<th class="px-3 py-2.5 text-center font-medium">R</th>
							<th class="px-3 py-2.5 text-center font-medium">PnL</th>
							<th class="px-3 py-2.5 text-center font-medium">Hold</th>
							<th class="px-3 py-2.5 text-right font-medium">Status</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-white/[0.05] tabular-nums">
						{#if backtestData.trades.length === 0}
							<tr>
								<td colspan="12" class="py-12 text-center text-[13px] text-[#8e8e93]">
									Tidak ada setup dengan skor ≥ {minScore} dan R:R ≥ {minRr} pada {candleCount} candle.
								</td>
							</tr>
						{:else}
							{#each backtestData.trades as trade (trade.id)}
								<tr
									onclick={() =>
										openInChart(
											backtestData!.symbol,
											backtestData!.timeframe,
											backtestData!.exchange
										)}
									class="group cursor-pointer transition-colors hover:bg-white/[0.03]"
								>
									<td class="px-3 py-2.5 text-center text-[#8e8e93]">{trade.tradeNum}</td>
									<td class="px-3 py-2.5 whitespace-nowrap text-[#d1d1d6]">
										{formatDate(trade.entryTime)}
									</td>
									<td class="px-3 py-2.5">
										<span
											class="rounded-full px-2 py-0.5 text-[11px] font-semibold {trade.direction ===
											'LONG'
												? 'bg-[#30d158]/15 text-[#30d158]'
												: 'bg-[#ff453a]/15 text-[#ff453a]'}"
										>
											{trade.direction === 'LONG' ? 'Long' : 'Short'}
										</span>
									</td>
									<td class="px-3 py-2.5 font-medium text-white"
										>${formatPrice(trade.entryPrice)}</td
									>
									<td class="px-3 py-2.5 text-[#ff453a]">${formatPrice(trade.stopLoss)}</td>
									<td class="px-3 py-2.5 text-[#30d158]">${formatPrice(trade.takeProfit)}</td>
									<td class="px-3 py-2.5 text-[#d1d1d6]">${formatPrice(trade.exitPrice)}</td>
									<td class="px-3 py-2.5 text-center text-[#98989d]">{trade.score}</td>
									<td
										class="px-3 py-2.5 text-center font-semibold {trade.rMultiple >= 0
											? 'text-[#30d158]'
											: 'text-[#ff453a]'}"
									>
										{trade.rMultiple >= 0 ? '+' : ''}{trade.rMultiple}R
									</td>
									<td
										class="px-3 py-2.5 text-center {trade.pnlPercent >= 0
											? 'text-[#30d158]'
											: 'text-[#ff453a]'}"
									>
										{trade.pnlPercent >= 0 ? '+' : ''}{trade.pnlPercent}%
									</td>
									<td class="px-3 py-2.5 text-center text-[#8e8e93]">{trade.holdingBars} bar</td>
									<td class="px-3 py-2.5 text-right">
										<span class="inline-flex items-center gap-1">
											<span
												class="rounded-full px-2 py-0.5 text-[10px] font-semibold {statusBadgeClass(
													trade.status
												)}"
											>
												{trade.status}
											</span>
											<ChevronRight
												class="h-3.5 w-3.5 text-[#636366] group-hover:text-white"
												aria-hidden="true"
											/>
										</span>
									</td>
								</tr>
							{/each}
						{/if}
					</tbody>
				</table>
			</div>
		</section>
	{/if}
</div>
