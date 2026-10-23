<script lang="ts">
	import { onMount } from 'svelte';
	import { marketStore } from '$lib/stores/market.svelte';
	import type { Timeframe } from '$lib/types/market';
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
			maxDrawdownPercent: number;
			expectancyR: number;
			avgHoldingBars: number;
		};
		equityCurve: EquityPoint[];
		trades: BacktestTrade[];
	};

	// Form parameters
	let symbol = $state(marketStore.symbol || 'BTCUSDT');
	let timeframe = $state<Timeframe>('1h');
	let candleCount = $state<number>(500);
	let minScore = $state<number>(70);

	let loading = $state(false);
	let error = $state<string | null>(null);
	let backtestData = $state<BacktestResult | null>(null);

	const coinPresets = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'DOGEUSDT', 'SUIUSDT'];

	onMount(() => {
		runSimulation();
	});

	async function runSimulation() {
		loading = true;
		error = null;
		try {
			const res = await fetch(
				`/api/backtest?symbol=${symbol}&timeframe=${timeframe}&candles=${candleCount}&minScore=${minScore}&minRr=1.5`
			);
			const json = await res.json();
			if (json.success && json.data) {
				backtestData = json.data;
			} else {
				throw new Error(json.error || 'Backtest failed');
			}
		} catch (err: any) {
			console.error('[Backtest Error]:', err);
			error = err?.message || 'Failed to run backtest simulation';
		} finally {
			loading = false;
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
	<title>Backtest Simulator — SANDX Terminal</title>
</svelte:head>

<div class="flex flex-col gap-3.5 max-w-[1920px] mx-auto pb-12">
	<!-- Page Header -->
	<div class="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-3.5 sm:p-4">
		<div>
			<div class="flex items-center gap-2">
				<History class="h-5 w-5 text-zinc-300" />
				<h1 class="text-base sm:text-lg font-bold tracking-tight text-zinc-100 font-mono">BACKTEST SIMULATOR</h1>
				<span class="rounded bg-indigo-500/15 px-2 py-0.5 text-[10px] font-mono font-semibold text-indigo-400 border border-indigo-500/30">
					WALK-FORWARD STATISTICAL ENGINE
				</span>
			</div>
			<p class="text-xs text-zinc-400 mt-1">
				Simulate trade setups on historical candles without lookahead bias to evaluate strategy expectancy.
			</p>
		</div>

		<!-- Quick Presets -->
		<div class="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
			<span class="text-zinc-500 text-[10px] uppercase font-semibold mr-1">Presets:</span>
			{#each coinPresets as cp}
				<button
					onclick={() => {
						symbol = cp;
						runSimulation();
					}}
					class="rounded-md px-2 py-0.5 transition-colors {symbol === cp ? 'bg-zinc-100 text-zinc-950 font-bold' : 'bg-zinc-800/80 text-zinc-400 hover:text-zinc-200 border border-zinc-700/60'}"
				>
					{cp.replace('USDT', '')}
				</button>
			{/each}
		</div>
	</div>

	<!-- Configuration Controls Form -->
	<div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-3 sm:p-4 text-xs">
		<div class="flex flex-wrap items-center gap-3 sm:gap-4">
			<!-- Symbol Input -->
			<div class="flex items-center gap-2">
				<span class="text-[11px] font-semibold text-zinc-400 uppercase font-mono">Pair:</span>
				<input
					type="text"
					bind:value={symbol}
					placeholder="e.g. BTCUSDT"
					class="w-28 rounded-lg border border-zinc-800 bg-zinc-950/80 px-2.5 py-1.5 font-mono text-xs font-bold text-zinc-100 uppercase focus:border-zinc-700 focus:outline-none"
				/>
			</div>

			<!-- Timeframe Pills -->
			<div class="flex items-center gap-1 font-mono">
				<span class="text-[10px] uppercase font-semibold text-zinc-500 mr-1 hidden sm:inline">Timeframe:</span>
				{#each (['15m', '1h', '4h', '1d'] as const) as tf}
					<button
						onclick={() => (timeframe = tf)}
						class="min-w-[32px] rounded-md px-2 py-1 text-[11px] font-mono font-medium transition-colors {timeframe === tf ? 'bg-zinc-100 text-zinc-950 font-bold shadow-xs' : 'bg-zinc-800/70 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 border border-zinc-700/50'}"
					>
						{tf.toUpperCase()}
					</button>
				{/each}
			</div>

			<!-- Sample Size -->
			<div class="flex items-center gap-1.5 font-mono">
				<span class="text-[10px] uppercase font-semibold text-zinc-500 mr-1 hidden sm:inline">Candles:</span>
				{#each ([300, 500, 1000] as const) as count}
					<button
						onclick={() => (candleCount = count)}
						class="rounded-md px-2 py-1 text-[11px] font-mono transition-colors {candleCount === count ? 'bg-zinc-700 text-zinc-100 font-semibold' : 'bg-zinc-800/50 text-zinc-400 hover:text-zinc-200 border border-zinc-800'}"
					>
						{count}
					</button>
				{/each}
			</div>

			<!-- Min Score -->
			<div class="flex items-center gap-1.5 font-mono">
				<span class="text-[10px] uppercase font-semibold text-zinc-500 mr-1 hidden sm:inline">Min Score:</span>
				{#each ([65, 70, 75, 80] as const) as score}
					<button
						onclick={() => (minScore = score)}
						class="rounded-md px-2 py-1 text-[11px] font-mono transition-colors {minScore === score ? 'bg-amber-950/80 text-amber-300 border border-amber-700/70 font-bold' : 'bg-zinc-800/50 text-zinc-400 hover:text-zinc-200 border border-zinc-800'}"
					>
						&ge;{score}
					</button>
				{/each}
			</div>
		</div>

		<!-- Run Simulation Button -->
		<button
			onclick={runSimulation}
			disabled={loading}
			class="flex items-center gap-1.5 rounded-lg bg-zinc-100 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-white transition-all shadow-xs cursor-pointer disabled:opacity-50 shrink-0"
		>
			{#if loading}
				<RefreshCw class="h-3.5 w-3.5 animate-spin text-zinc-950" />
				<span>Simulating...</span>
			{:else}
				<Play class="h-3.5 w-3.5 fill-zinc-950" />
				<span>Run Backtest</span>
			{/if}
		</button>
	</div>

	<!-- Results Section -->
	{#if error}
		<div class="flex items-center justify-center gap-2 rounded-xl border border-rose-900/60 bg-rose-950/30 p-6 text-rose-400">
			<ShieldAlert class="h-5 w-5 shrink-0" />
			<span>{error}</span>
		</div>
	{:else if backtestData}
		<!-- KPI Summary Cards Grid -->
		<div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3 text-xs font-mono">
			<!-- 1. Win Rate -->
			<div class="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
				<div class="flex items-center justify-between text-zinc-400">
					<span class="text-[10px] uppercase font-semibold">Win Rate</span>
					<Percent class="h-3.5 w-3.5 text-zinc-500" />
				</div>
				<div class="text-xl sm:text-2xl font-bold {backtestData.summary.winRate >= 50 ? 'text-emerald-400' : 'text-zinc-200'} mt-1">
					{backtestData.summary.winRate}%
				</div>
				<div class="text-[10px] text-zinc-500 mt-1">
					{backtestData.summary.wins}W / {backtestData.summary.losses}L
				</div>
			</div>

			<!-- 2. Profit Factor -->
			<div class="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
				<div class="flex items-center justify-between text-zinc-400">
					<span class="text-[10px] uppercase font-semibold">Profit Factor</span>
					<Award class="h-3.5 w-3.5 text-zinc-500" />
				</div>
				<div class="text-xl sm:text-2xl font-bold {backtestData.summary.profitFactor >= 1.5 ? 'text-emerald-400' : backtestData.summary.profitFactor >= 1.0 ? 'text-amber-400' : 'text-rose-400'} mt-1">
					{backtestData.summary.profitFactor}
				</div>
				<div class="text-[10px] text-zinc-500 mt-1">Gross Win / Loss</div>
			</div>

			<!-- 3. Total Return (R) -->
			<div class="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
				<div class="flex items-center justify-between text-zinc-400">
					<span class="text-[10px] uppercase font-semibold">Total Return</span>
					<TrendingUp class="h-3.5 w-3.5 text-zinc-500" />
				</div>
				<div class="text-xl sm:text-2xl font-bold {backtestData.summary.totalR >= 0 ? 'text-emerald-400' : 'text-rose-400'} mt-1">
					{backtestData.summary.totalR >= 0 ? '+' : ''}{backtestData.summary.totalR}R
				</div>
				<div class="text-[10px] text-zinc-500 mt-1">Cumulative Edge</div>
			</div>

			<!-- 4. Max Drawdown -->
			<div class="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
				<div class="flex items-center justify-between text-zinc-400">
					<span class="text-[10px] uppercase font-semibold">Max Drawdown</span>
					<TrendingDown class="h-3.5 w-3.5 text-zinc-500" />
				</div>
				<div class="text-xl sm:text-2xl font-bold text-rose-400 mt-1">
					-{backtestData.summary.maxDrawdownR}R
				</div>
				<div class="text-[10px] text-zinc-500 mt-1">Peak-to-Trough</div>
			</div>

			<!-- 5. Expectancy per Trade -->
			<div class="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
				<div class="flex items-center justify-between text-zinc-400">
					<span class="text-[10px] uppercase font-semibold">Expectancy (EV)</span>
					<Flame class="h-3.5 w-3.5 text-zinc-500" />
				</div>
				<div class="text-xl sm:text-2xl font-bold {backtestData.summary.expectancyR >= 0 ? 'text-emerald-400' : 'text-rose-400'} mt-1">
					{backtestData.summary.expectancyR >= 0 ? '+' : ''}{backtestData.summary.expectancyR}R
				</div>
				<div class="text-[10px] text-zinc-500 mt-1">Avg R per trade</div>
			</div>

			<!-- 6. Total Trades & Duration -->
			<div class="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
				<div class="flex items-center justify-between text-zinc-400">
					<span class="text-[10px] uppercase font-semibold">Sample Size</span>
					<BarChart2 class="h-3.5 w-3.5 text-zinc-500" />
				</div>
				<div class="text-xl sm:text-2xl font-bold text-zinc-100 mt-1">
					{backtestData.summary.totalTrades} Trades
				</div>
				<div class="text-[10px] text-zinc-500 mt-1">Avg {backtestData.summary.avgHoldingBars} candles</div>
			</div>
		</div>

		<!-- Equity Curve Chart -->
		<div class="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
			<div class="flex items-center justify-between mb-3">
				<div class="flex items-center gap-2">
					<BarChart2 class="h-4 w-4 text-zinc-400" />
					<h3 class="text-xs font-bold font-mono text-zinc-200 uppercase tracking-wider">
						Cumulative Equity Curve (R-Multiple Growth)
					</h3>
				</div>
				<div class="text-[10px] font-mono text-zinc-500">
					{formatDate(backtestData.period.start)} — {formatDate(backtestData.period.end)}
				</div>
			</div>

			<!-- Responsive SVG Curve -->
			<div class="relative w-full h-[180px] bg-zinc-950/60 rounded-lg border border-zinc-800/80 overflow-hidden flex items-center justify-center">
				{#if chartPoints}
					<svg class="w-full h-full" viewBox="0 0 800 180" preserveAspectRatio="none">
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
							stroke={backtestData.summary.totalR >= 0 ? '#10b981' : '#f43f5e'}
							stroke-width="2.5"
							stroke-linecap="round"
							stroke-linejoin="round"
							points={chartPoints}
						/>
					</svg>

					<!-- Zero Label -->
					<div class="absolute right-3 top-2 text-[10px] font-mono text-zinc-500">
						Baseline: 0.0R
					</div>
				{:else}
					<div class="text-xs text-zinc-500 font-mono">No trades executed with current parameters.</div>
				{/if}
			</div>
		</div>

		<!-- Historical Trade Log Journal Table -->
		<div class="rounded-xl border border-zinc-800 bg-zinc-900/40 overflow-hidden">
			<div class="flex items-center justify-between border-b border-zinc-800 px-4 py-3 bg-zinc-950/60">
				<div class="flex items-center gap-2">
					<Clock class="h-4 w-4 text-zinc-400" />
					<h3 class="text-xs font-bold font-mono text-zinc-200 uppercase tracking-wider">
						Simulated Trade Log ({backtestData.trades.length} Executed)
					</h3>
				</div>
				<span class="text-[10px] font-mono text-zinc-500">Chronological Audit</span>
			</div>

			<div class="overflow-x-auto">
				<table class="w-full text-left text-xs text-zinc-200 font-mono">
					<thead class="border-b border-zinc-800 bg-zinc-950/80 text-[10px] uppercase text-zinc-400">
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
							{#each backtestData.trades as trade}
								<tr class="hover:bg-zinc-800/40 transition-colors">
									<td class="px-3 py-2.5 text-center text-zinc-500">{trade.tradeNum}</td>
									<td class="px-3 py-2.5 text-zinc-300">{formatDate(trade.entryTime)}</td>
									<td class="px-3 py-2.5">
										<span class="rounded px-1.5 py-0.5 text-[9px] font-bold {trade.direction === 'LONG' ? 'bg-emerald-950 text-emerald-400 border border-emerald-800/60' : 'bg-rose-950 text-rose-400 border border-rose-800/60'}">
											{trade.direction}
										</span>
									</td>
									<td class="px-3 py-2.5 font-semibold text-zinc-200">${formatPrice(trade.entryPrice)}</td>
									<td class="px-3 py-2.5 text-rose-400">${formatPrice(trade.stopLoss)}</td>
									<td class="px-3 py-2.5 text-emerald-400">${formatPrice(trade.takeProfit)}</td>
									<td class="px-3 py-2.5 text-zinc-300">${formatPrice(trade.exitPrice)}</td>
									<td class="px-3 py-2.5 text-center font-bold {trade.rMultiple > 0 ? 'text-emerald-400' : 'text-rose-400'}">
										{trade.rMultiple > 0 ? '+' : ''}{trade.rMultiple}R
									</td>
									<td class="px-3 py-2.5 text-center {trade.pnlPercent >= 0 ? 'text-emerald-400' : 'text-rose-400'}">
										{trade.pnlPercent >= 0 ? '+' : ''}{trade.pnlPercent}%
									</td>
									<td class="px-3 py-2.5 text-center text-zinc-400">{trade.holdingBars} bars</td>
									<td class="px-3 py-2.5 text-right">
										{#if trade.status === 'WIN'}
											<span class="inline-flex items-center gap-1 text-emerald-400 font-semibold">
												<CheckCircle2 class="h-3 w-3" />
												WIN
											</span>
										{:else if trade.status === 'LOSS'}
											<span class="inline-flex items-center gap-1 text-rose-400 font-semibold">
												<XCircle class="h-3 w-3" />
												LOSS
											</span>
										{:else}
											<span class="inline-flex items-center gap-1 text-amber-400 font-semibold">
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
