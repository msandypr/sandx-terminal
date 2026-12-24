<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { marketStore } from '$lib/stores/market.svelte';
	import {
		EXCHANGE_META,
		VALID_EXCHANGES,
		type ExchangeId,
		type Timeframe
	} from '$lib/types/market';
	import { formatPrice } from '$lib/utils';
	import {
		History,
		Play,
		RefreshCw,
		TrendingUp,
		TrendingDown,
		ShieldAlert,
		CheckCircle2,
		XCircle,
		Clock,
		BarChart2,
		Award,
		Percent,
		Flame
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
		pnlPercent: number;
		tradeNum: number;
	};

	type BacktestResult = {
		symbol: string;
		timeframe: Timeframe;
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
			avgHoldingBars: number;
		};
		equityCurve: EquityPoint[];
		trades: BacktestTrade[];
	};

	// Form parameters
	let symbol = $state(marketStore.symbol || 'BTCUSDT');
	let exchange = $state<ExchangeId>(marketStore.exchange);
	let timeframe = $state<Timeframe>('1h');
	let candleCount = $state<number>(500);
	let minScore = $state<number>(70);

	let loading = $state(false);
	let error = $state<string | null>(null);
	let backtestData = $state<BacktestResult | null>(null);

	const coinPresets = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XAUUSDT', 'DOGEUSDT', 'SUIUSDT'];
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
		try {
			const res = await fetch(
				`/api/backtest?symbol=${symbol}&timeframe=${timeframe}&candles=${candleCount}&minScore=${minScore}&minRr=1.5&exchange=${exchange}`,
				{ signal: controller.signal }
			);
			const json = await res.json();
			if (controller.signal.aborted) return;
			if (json.success && json.data) {
				backtestData = json.data;
			} else {
				throw new Error(json.error || 'Backtest failed');
			}
		} catch (err: unknown) {
			if (err instanceof DOMException && err.name === 'AbortError') return;
			console.error('[Backtest Error]:', err);
			error = err instanceof Error ? err.message : 'Failed to run backtest simulation';
		} finally {
			if (!controller.signal.aborted) {
				loading = false;
			}
		}
	}

	function formatDate(ts: number) {
		const d = new Date(ts);
		return d.toLocaleDateString('en-US', {
			month: 'short',
			day: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		});
	}

	// SVG Equity Curve Calculations
	let chartPoints = $derived.by(() => {
		if (!backtestData || backtestData.equityCurve.length < 2) return '';
		const curve = backtestData.equityCurve;
		const values = curve.map((p) => p.equityR);
		const minVal = Math.min(...values, 0);
		const maxVal = Math.max(...values, 0);
		const range = maxVal - minVal === 0 ? 1 : maxVal - minVal;

		const width = 800;
		const height = 180;
		const padding = 20;

		return curve
			.map((p, idx) => {
				const x = padding + (idx / (curve.length - 1)) * (width - padding * 2);
				const y = height - padding - ((p.equityR - minVal) / range) * (height - padding * 2);
				return `${x.toFixed(1)},${y.toFixed(1)}`;
			})
			.join(' ');
	});

	let zeroLineY = $derived.by(() => {
		if (!backtestData || backtestData.equityCurve.length < 2) return 90;
		const values = backtestData.equityCurve.map((p) => p.equityR);
		const minVal = Math.min(...values, 0);
		const maxVal = Math.max(...values, 0);
		const range = maxVal - minVal === 0 ? 1 : maxVal - minVal;

		const height = 180;
		const padding = 20;
		return height - padding - ((0 - minVal) / range) * (height - padding * 2);
	});
</script>

<svelte:head>
	<title>Backtest Simulator · SANDX Terminal</title>
</svelte:head>

<div class="mx-auto flex max-w-[1920px] flex-col gap-3.5 pb-12">
	<!-- Page Header -->
	<div
		class="flex flex-col justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#1c1c1e] p-4 md:flex-row md:items-center"
	>
		<div>
			<div class="flex flex-wrap items-center gap-2">
				<History class="h-5 w-5 text-[#0a84ff]" aria-hidden="true" />
				<h1 class="text-[16px] font-bold tracking-tight text-white sm:text-[18px]">
					Backtest Simulator
				</h1>
				<span
					class="rounded-md bg-[#0a84ff]/15 px-2 py-0.5 text-[10px] font-semibold text-[#64d2ff]"
				>
					Walk-Forward Engine
				</span>
			</div>
			<p class="mt-1 text-[12px] text-[#98989d]">
				Simulasi setup trading pada candle historis tanpa lookahead bias untuk crypto dan Gold
				(XAU).
			</p>
		</div>

		<!-- Quick Presets -->
		<div class="flex flex-wrap items-center gap-1.5 text-[11px]">
			<span class="mr-1 text-[10px] font-semibold text-[#8e8e93] uppercase">Preset:</span>
			{#each coinPresets as cp (cp)}
				<button
					type="button"
					onclick={() => {
						symbol = cp;
						if (cp === 'XAUUSDT') exchange = 'binance_perp';
						runSimulation();
					}}
					class="rounded-lg px-2.5 py-1 font-medium transition-colors {symbol === cp
						? cp === 'XAUUSDT'
							? 'bg-[#ffd60a] font-semibold text-black'
							: 'bg-[#0a84ff] font-semibold text-white'
						: 'bg-[#2c2c2e] text-[#d1d1d6] hover:bg-[#3a3a3c] hover:text-white'}"
				>
					{cp.replace('USDT', '')}
				</button>
			{/each}
		</div>
	</div>

	<!-- Configuration Controls Form -->
	<div
		class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#1c1c1e] p-3.5 text-[12px] sm:p-4"
	>
		<div class="flex flex-wrap items-center gap-3 sm:gap-4">
			<!-- Symbol Input -->
			<div class="flex items-center gap-2">
				<span class="text-[11px] font-semibold text-[#8e8e93]">Pair</span>
				<input
					type="text"
					bind:value={symbol}
					placeholder="BTCUSDT"
					class="w-28 rounded-lg border-0 bg-[#141416] px-2.5 py-1.5 text-[12px] font-semibold text-white uppercase focus:ring-2 focus:ring-[#0a84ff] focus:outline-none"
				/>
			</div>

			<!-- Exchange Select -->
			<div class="flex items-center gap-2">
				<span class="text-[11px] font-semibold text-[#8e8e93]">Exchange</span>
				<select
					aria-label="Pilih exchange backtest"
					bind:value={exchange}
					class="rounded-lg border-0 bg-[#141416] py-1.5 pr-8 pl-2.5 text-[12px] font-medium text-[#f5f5f7] focus:ring-2 focus:ring-[#0a84ff] focus:outline-none"
				>
					{#each VALID_EXCHANGES as ex (ex)}
						<option value={ex}>{EXCHANGE_META[ex].label}</option>
					{/each}
				</select>
			</div>

			<!-- Timeframe Pills (aligned with active Chart timeframes) -->
			<div class="flex flex-wrap items-center gap-1">
				<span class="mr-1 hidden text-[11px] font-semibold text-[#8e8e93] sm:inline">TF</span>
				{#each backtestTimeframes as tf (tf)}
					<button
						type="button"
						onclick={() => (timeframe = tf)}
						class="min-w-[34px] rounded-lg px-2 py-1 text-[11px] font-medium tabular-nums transition-colors {timeframe ===
						tf
							? 'bg-[#0a84ff] font-semibold text-white'
							: 'bg-[#141416] text-[#98989d] hover:bg-[#2c2c2e] hover:text-white'}"
					>
						{tf.toUpperCase()}
					</button>
				{/each}
			</div>

			<!-- Sample Size -->
			<div class="flex items-center gap-1">
				<span class="mr-1 hidden text-[11px] font-semibold text-[#8e8e93] sm:inline">Candle</span>
				{#each [300, 500, 1000] as const as count (count)}
					<button
						type="button"
						onclick={() => (candleCount = count)}
						class="rounded-lg px-2 py-1 text-[11px] tabular-nums transition-colors {candleCount ===
						count
							? 'bg-[#2c2c2e] font-semibold text-white'
							: 'bg-[#141416] text-[#98989d] hover:bg-[#2c2c2e] hover:text-white'}"
					>
						{count}
					</button>
				{/each}
			</div>

			<!-- Min Score -->
			<div class="flex items-center gap-1">
				<span class="mr-1 hidden text-[11px] font-semibold text-[#8e8e93] sm:inline">Min Score</span
				>
				{#each [65, 70, 75, 80] as const as score (score)}
					<button
						type="button"
						onclick={() => (minScore = score)}
						class="rounded-lg px-2 py-1 text-[11px] tabular-nums transition-colors {minScore ===
						score
							? 'bg-[#ffd60a]/15 font-semibold text-[#ffd60a]'
							: 'bg-[#141416] text-[#98989d] hover:bg-[#2c2c2e] hover:text-white'}"
					>
						&ge;{score}
					</button>
				{/each}
			</div>
		</div>

		<!-- Run Simulation Button -->
		<button
			type="button"
			onclick={runSimulation}
			disabled={loading}
			class="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#0a84ff] px-4 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-[#0071e3] disabled:opacity-50"
		>
			{#if loading}
				<RefreshCw class="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
				<span>Simulating...</span>
			{:else}
				<Play class="h-3.5 w-3.5 fill-white" aria-hidden="true" />
				<span>Run Backtest</span>
			{/if}
		</button>
	</div>

	<!-- Results Section -->
	{#if error}
		<div
			class="flex items-center justify-center gap-2 rounded-xl border border-rose-900/60 bg-rose-950/30 p-6 text-rose-400"
		>
			<ShieldAlert class="h-5 w-5 shrink-0" />
			<span>{error}</span>
		</div>
	{:else if backtestData}
		<!-- KPI Summary Cards Grid -->
		<div class="grid grid-cols-2 gap-2.5 font-mono text-xs sm:grid-cols-3 sm:gap-3 lg:grid-cols-6">
			<!-- 1. Win Rate -->
			<div
				class="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900/50 p-3"
			>
				<div class="flex items-center justify-between text-zinc-400">
					<span class="text-[10px] font-semibold uppercase">Win Rate</span>
					<Percent class="h-3.5 w-3.5 text-zinc-500" />
				</div>
				<div
					class="text-xl font-bold sm:text-2xl {backtestData.summary.winRate >= 50
						? 'text-emerald-400'
						: 'text-zinc-200'} mt-1"
				>
					{backtestData.summary.winRate}%
				</div>
				<div class="mt-1 text-[10px] text-zinc-500">
					{backtestData.summary.wins}W / {backtestData.summary.losses}L
				</div>
			</div>

			<!-- 2. Profit Factor -->
			<div
				class="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900/50 p-3"
			>
				<div class="flex items-center justify-between text-zinc-400">
					<span class="text-[10px] font-semibold uppercase">Profit Factor</span>
					<Award class="h-3.5 w-3.5 text-zinc-500" />
				</div>
				<div
					class="text-xl font-bold sm:text-2xl {backtestData.summary.profitFactor >= 1.5
						? 'text-emerald-400'
						: backtestData.summary.profitFactor >= 1.0
							? 'text-amber-400'
							: 'text-rose-400'} mt-1"
				>
					{backtestData.summary.profitFactor}
				</div>
				<div class="mt-1 text-[10px] text-zinc-500">Gross Win / Loss</div>
			</div>

			<!-- 3. Total Return (R) -->
			<div
				class="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900/50 p-3"
			>
				<div class="flex items-center justify-between text-zinc-400">
					<span class="text-[10px] font-semibold uppercase">Total Return</span>
					<TrendingUp class="h-3.5 w-3.5 text-zinc-500" />
				</div>
				<div
					class="text-xl font-bold sm:text-2xl {backtestData.summary.totalR >= 0
						? 'text-emerald-400'
						: 'text-rose-400'} mt-1"
				>
					{backtestData.summary.totalR >= 0 ? '+' : ''}{backtestData.summary.totalR}R
				</div>
				<div class="mt-1 text-[10px] text-zinc-500">Cumulative Edge</div>
			</div>

			<!-- 4. Max Drawdown -->
			<div
				class="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900/50 p-3"
			>
				<div class="flex items-center justify-between text-zinc-400">
					<span class="text-[10px] font-semibold uppercase">Max Drawdown</span>
					<TrendingDown class="h-3.5 w-3.5 text-zinc-500" />
				</div>
				<div class="mt-1 text-xl font-bold text-rose-400 sm:text-2xl">
					-{backtestData.summary.maxDrawdownR}R
				</div>
				<div class="mt-1 text-[10px] text-zinc-500">Peak-to-Trough</div>
			</div>

			<!-- 5. Expectancy per Trade -->
			<div
				class="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900/50 p-3"
			>
				<div class="flex items-center justify-between text-zinc-400">
					<span class="text-[10px] font-semibold uppercase">Expectancy (EV)</span>
					<Flame class="h-3.5 w-3.5 text-zinc-500" />
				</div>
				<div
					class="text-xl font-bold sm:text-2xl {backtestData.summary.expectancyR >= 0
						? 'text-emerald-400'
						: 'text-rose-400'} mt-1"
				>
					{backtestData.summary.expectancyR >= 0 ? '+' : ''}{backtestData.summary.expectancyR}R
				</div>
				<div class="mt-1 text-[10px] text-zinc-500">Avg R per trade</div>
			</div>

			<!-- 6. Total Trades & Duration -->
			<div
				class="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900/50 p-3"
			>
				<div class="flex items-center justify-between text-zinc-400">
					<span class="text-[10px] font-semibold uppercase">Sample Size</span>
					<BarChart2 class="h-3.5 w-3.5 text-zinc-500" />
				</div>
				<div class="mt-1 text-xl font-bold text-zinc-100 sm:text-2xl">
					{backtestData.summary.totalTrades} Trades
				</div>
				<div class="mt-1 text-[10px] text-zinc-500">
					Avg {backtestData.summary.avgHoldingBars} candles
				</div>
			</div>
		</div>

		<!-- Equity Curve Chart -->
		<div class="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
			<div class="mb-3 flex items-center justify-between">
				<div class="flex items-center gap-2">
					<BarChart2 class="h-4 w-4 text-zinc-400" />
					<h3 class="font-mono text-xs font-bold tracking-wider text-zinc-200 uppercase">
						Cumulative Equity Curve (R-Multiple Growth)
					</h3>
				</div>
				<div class="font-mono text-[10px] text-zinc-500">
					{formatDate(backtestData.period.start)} - {formatDate(backtestData.period.end)}
				</div>
			</div>

			<!-- Responsive SVG Curve -->
			<div
				class="relative flex h-[180px] w-full items-center justify-center overflow-hidden rounded-lg border border-zinc-800/80 bg-zinc-950/60"
			>
				{#if chartPoints}
					<svg class="h-full w-full" viewBox="0 0 800 180" preserveAspectRatio="none">
						<!-- Zero Baseline -->
						<line
							x1="20"
							y1={zeroLineY}
							x2="780"
							y2={zeroLineY}
							stroke="#3f3f46"
							stroke-dasharray="4"
							stroke-width="1"
						/>

						<!-- Equity Curve Line -->
						<polyline
							fill="none"
							stroke={backtestData.summary.totalR >= 0 ? '#30d158' : '#ff453a'}
							stroke-width="2.5"
							stroke-linecap="round"
							stroke-linejoin="round"
							points={chartPoints}
						/>
					</svg>

					<!-- Zero Label -->
					<div class="absolute top-2 right-3 font-mono text-[10px] text-zinc-500">
						Baseline: 0.0R
					</div>
				{:else}
					<div class="font-mono text-xs text-zinc-500">
						No trades executed with current parameters.
					</div>
				{/if}
			</div>
		</div>

		<!-- Historical Trade Log Journal Table -->
		<div class="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/40">
			<div
				class="flex items-center justify-between border-b border-zinc-800 bg-zinc-950/60 px-4 py-3"
			>
				<div class="flex items-center gap-2">
					<Clock class="h-4 w-4 text-zinc-400" />
					<h3 class="font-mono text-xs font-bold tracking-wider text-zinc-200 uppercase">
						Simulated Trade Log ({backtestData.trades.length} Executed)
					</h3>
				</div>
				<span class="font-mono text-[10px] text-zinc-500">Chronological Audit</span>
			</div>

			<div class="overflow-x-auto">
				<table class="w-full text-left font-mono text-xs text-zinc-200">
					<thead
						class="border-b border-zinc-800 bg-zinc-950/80 text-[10px] text-zinc-400 uppercase"
					>
						<tr>
							<th class="px-3 py-2.5 text-center">#</th>
							<th class="px-3 py-2.5">Entry Date</th>
							<th class="px-3 py-2.5">Type</th>
							<th class="px-3 py-2.5">Entry</th>
							<th class="px-3 py-2.5">Stop Loss</th>
							<th class="px-3 py-2.5">Take Profit</th>
							<th class="px-3 py-2.5">Exit</th>
							<th class="px-3 py-2.5 text-center">R-Return</th>
							<th class="px-3 py-2.5 text-center">PnL %</th>
							<th class="px-3 py-2.5 text-center">Held</th>
							<th class="px-3 py-2.5 text-right">Outcome</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-zinc-800/60 text-[11px]">
						{#if backtestData.trades.length === 0}
							<tr>
								<td colspan="11" class="py-12 text-center text-zinc-500">
									No setup met the minimum confluence score of {minScore} on {candleCount} candles.
								</td>
							</tr>
						{:else}
							{#each backtestData.trades as trade (trade.id)}
								<tr class="transition-colors hover:bg-zinc-800/40">
									<td class="px-3 py-2.5 text-center text-zinc-500">{trade.tradeNum}</td>
									<td class="px-3 py-2.5 text-zinc-300">{formatDate(trade.entryTime)}</td>
									<td class="px-3 py-2.5">
										<span
											class="rounded px-1.5 py-0.5 text-[9px] font-bold {trade.direction === 'LONG'
												? 'border border-emerald-800/60 bg-emerald-950 text-emerald-400'
												: 'border border-rose-800/60 bg-rose-950 text-rose-400'}"
										>
											{trade.direction}
										</span>
									</td>
									<td class="px-3 py-2.5 font-semibold text-zinc-200"
										>${formatPrice(trade.entryPrice)}</td
									>
									<td class="px-3 py-2.5 text-rose-400">${formatPrice(trade.stopLoss)}</td>
									<td class="px-3 py-2.5 text-emerald-400">${formatPrice(trade.takeProfit)}</td>
									<td class="px-3 py-2.5 text-zinc-300">${formatPrice(trade.exitPrice)}</td>
									<td
										class="px-3 py-2.5 text-center font-bold {trade.rMultiple > 0
											? 'text-emerald-400'
											: 'text-rose-400'}"
									>
										{trade.rMultiple > 0 ? '+' : ''}{trade.rMultiple}R
									</td>
									<td
										class="px-3 py-2.5 text-center {trade.pnlPercent >= 0
											? 'text-emerald-400'
											: 'text-rose-400'}"
									>
										{trade.pnlPercent >= 0 ? '+' : ''}{trade.pnlPercent}%
									</td>
									<td class="px-3 py-2.5 text-center text-zinc-400">{trade.holdingBars} bars</td>
									<td class="px-3 py-2.5 text-right">
										{#if trade.status === 'WIN'}
											<span class="inline-flex items-center gap-1 font-semibold text-emerald-400">
												<CheckCircle2 class="h-3 w-3" />
												WIN
											</span>
										{:else if trade.status === 'LOSS'}
											<span class="inline-flex items-center gap-1 font-semibold text-rose-400">
												<XCircle class="h-3 w-3" />
												LOSS
											</span>
										{:else}
											<span class="inline-flex items-center gap-1 font-semibold text-amber-400">
												<Clock class="h-3 w-3" />
												TIMEOUT
											</span>
										{/if}
									</td>
								</tr>
							{/each}
						{/if}
					</tbody>
				</table>
			</div>
		</div>
	{/if}
</div>
