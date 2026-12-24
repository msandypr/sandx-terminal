<script lang="ts">
	import { onMount } from 'svelte';
	import { formatPrice } from '$lib/utils';
	import {
		Calculator,
		X,
		ShieldCheck,
		AlertTriangle,
		TrendingUp,
		TrendingDown,
		Copy,
		Check,
		DollarSign
	} from 'lucide-svelte';

	let {
		isOpen = $bindable(false),
		symbol = 'BTCUSDT',
		direction = 'LONG',
		entry = 0,
		stopLoss = 0,
		takeProfit = 0
	}: {
		isOpen: boolean;
		symbol: string;
		direction: 'LONG' | 'SHORT' | string;
		entry: number;
		stopLoss: number;
		takeProfit: number;
	} = $props();

	let accountEquity = $state(1000);
	let riskPercent = $state(1.0);
	let copied = $state(false);

	onMount(() => {
		try {
			const savedEquity = localStorage.getItem('sandx_account_equity');
			if (savedEquity) accountEquity = parseFloat(savedEquity) || 1000;

			const savedRisk = localStorage.getItem('sandx_risk_percent');
			if (savedRisk) riskPercent = parseFloat(savedRisk) || 1.0;
		} catch {
			// Ignore blocked localStorage.
		}
	});

	function savePreferences() {
		try {
			localStorage.setItem('sandx_account_equity', accountEquity.toString());
			localStorage.setItem('sandx_risk_percent', riskPercent.toString());
		} catch {
			// Ignore storage quota or private-mode failures.
		}
	}

	function handleEquityChange(e: Event) {
		const val = parseFloat((e.target as HTMLInputElement).value) || 0;
		accountEquity = Math.max(0, val);
		savePreferences();
	}

	function handleRiskChange(val: number) {
		riskPercent = val;
		savePreferences();
	}

	// Calculations
	let riskAmountUsd = $derived(accountEquity * (riskPercent / 100));
	let stopDistanceUsd = $derived(Math.abs(entry - stopLoss));
	let stopDistancePercent = $derived(entry > 0 ? (stopDistanceUsd / entry) * 100 : 0);

	let positionSizeUsd = $derived(
		stopDistancePercent > 0 ? riskAmountUsd / (stopDistancePercent / 100) : 0
	);
	let positionQtyCoin = $derived(entry > 0 ? positionSizeUsd / entry : 0);
	let effectiveLeverage = $derived(accountEquity > 0 ? positionSizeUsd / accountEquity : 0);

	let targetDistanceUsd = $derived(Math.abs(takeProfit - entry));
	let targetProfitUsd = $derived(positionQtyCoin * targetDistanceUsd);
	let calculatedRr = $derived(stopDistanceUsd > 0 ? targetDistanceUsd / stopDistanceUsd : 0);

	function copyPositionSize() {
		const text = positionQtyCoin.toFixed(4);
		navigator.clipboard.writeText(text);
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}
</script>

{#if isOpen}
	<div
		class="animate-in fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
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
			class="flex w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 text-xs text-zinc-200 shadow-2xl"
		>
			<!-- Modal Header -->
			<div
				class="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/60 px-5 py-4"
			>
				<div class="flex items-center gap-2.5">
					<div
						class="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/15 text-sky-400"
					>
						<Calculator class="h-4 w-4" />
					</div>
					<div>
						<div class="flex items-center gap-2">
							<h3 class="font-mono text-sm font-bold text-zinc-100">POSITION SIZE CALCULATOR</h3>
							<span
								class="py-0.2 rounded px-1.5 font-mono text-[9px] font-bold {direction === 'LONG'
									? 'border border-emerald-800 bg-emerald-950 text-emerald-400'
									: 'border border-rose-800 bg-rose-950 text-rose-400'}"
							>
								{direction}
							</span>
						</div>
						<p class="mt-0.5 font-mono text-[10px] text-zinc-400">
							Asymmetric risk sizing for {symbol}
						</p>
					</div>
				</div>

				<button
					onclick={() => (isOpen = false)}
					class="cursor-pointer rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-white"
				>
					<X class="h-4 w-4" />
				</button>
			</div>

			<!-- Modal Body -->
			<div class="flex max-h-[75vh] flex-col gap-4 overflow-y-auto p-5">
				<!-- Input Grid: Account Equity & Risk % -->
				<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
					<!-- Account Equity -->
					<div class="flex flex-col gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
						<span class="font-mono text-[10px] font-semibold text-zinc-400 uppercase"
							>Account Equity ($)</span
						>
						<div class="relative mt-0.5 flex items-center">
							<DollarSign class="absolute left-2.5 h-3.5 w-3.5 text-zinc-500" />
							<input
								type="number"
								value={accountEquity}
								oninput={handleEquityChange}
								min="10"
								step="100"
								class="w-full rounded-lg border border-zinc-800 bg-zinc-950 py-1.5 pr-3 pl-8 font-mono text-sm font-bold text-zinc-100 focus:border-zinc-700 focus:outline-none"
							/>
						</div>
					</div>

					<!-- Risk Percentage -->
					<div class="flex flex-col gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
						<div class="flex items-center justify-between">
							<span class="font-mono text-[10px] font-semibold text-zinc-400 uppercase"
								>Risk per Trade</span
							>
							<span class="font-mono text-[11px] font-bold text-amber-400"
								>{riskPercent}% (${riskAmountUsd.toFixed(1)})</span
							>
						</div>
						<div class="mt-1 grid grid-cols-4 gap-1 font-mono">
							{#each [0.5, 1.0, 2.0, 3.0] as r (r)}
								<button
									onclick={() => handleRiskChange(r)}
									class="cursor-pointer rounded-md py-1 text-center text-[10px] font-bold transition-colors {riskPercent ===
									r
										? 'bg-zinc-100 text-zinc-950'
										: 'bg-zinc-800/80 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'}"
								>
									{r}%
								</button>
							{/each}
						</div>
					</div>
				</div>

				<!-- Execution Levels Reference -->
				<div class="rounded-xl border border-zinc-800 bg-zinc-900/40 p-3.5 font-mono text-[11px]">
					<div class="mb-2 text-[10px] font-semibold text-zinc-400 uppercase">
						Active Setup Parameters
					</div>
					<div class="grid grid-cols-3 gap-2">
						<div class="flex flex-col">
							<span class="text-[10px] text-zinc-400">Entry</span>
							<span class="mt-0.5 text-xs font-bold text-zinc-100">${formatPrice(entry)}</span>
						</div>
						<div class="flex flex-col">
							<span class="text-[10px] text-zinc-400">Stop Loss</span>
							<span class="mt-0.5 text-xs font-bold text-rose-400">${formatPrice(stopLoss)}</span>
							<span class="text-[9px] text-rose-500/80">-{stopDistancePercent.toFixed(2)}%</span>
						</div>
						<div class="flex flex-col">
							<span class="text-[10px] text-zinc-400">Take Profit</span>
							<span class="mt-0.5 text-xs font-bold text-emerald-400"
								>${formatPrice(takeProfit)}</span
							>
							<span class="text-[9px] text-emerald-500/80">+{calculatedRr.toFixed(2)}R</span>
						</div>
					</div>
				</div>

				<!-- Calculated Sizing Results (Hero Card) -->
				<div class="rounded-xl border border-sky-900/40 bg-sky-950/20 p-4 font-mono text-xs">
					<div class="mb-2 flex items-center justify-between text-zinc-300">
						<span class="text-[10px] font-semibold tracking-wider text-sky-400 uppercase"
							>Recommended Position Sizing</span
						>
						<button
							onclick={copyPositionSize}
							class="flex cursor-pointer items-center gap-1 rounded bg-zinc-800/80 px-2 py-1 text-[10px] text-zinc-300 transition-colors hover:bg-zinc-700 hover:text-white"
						>
							{#if copied}
								<Check class="h-3 w-3 text-emerald-400" />
								<span class="text-emerald-400">Copied</span>
							{:else}
								<Copy class="h-3 w-3" />
								<span>Copy Qty</span>
							{/if}
						</button>
					</div>

					<div class="mt-3 grid grid-cols-2 gap-3">
						<div>
							<div class="text-[10px] text-zinc-400">Position Value ($)</div>
							<div class="mt-0.5 font-mono text-lg font-bold text-zinc-100">
								${positionSizeUsd.toLocaleString(undefined, {
									minimumFractionDigits: 2,
									maximumFractionDigits: 2
								})}
							</div>
						</div>
						<div>
							<div class="text-[10px] text-zinc-400">Quantity ({symbol.replace('USDT', '')})</div>
							<div class="mt-0.5 font-mono text-lg font-bold text-sky-400">
								{positionQtyCoin.toFixed(4)}
							</div>
						</div>
					</div>

					<!-- Risk & Reward Dollar Projections -->
					<div class="mt-4 grid grid-cols-2 gap-3 border-t border-sky-900/40 pt-3">
						<div class="flex items-center gap-2">
							<TrendingDown class="h-4 w-4 shrink-0 text-rose-400" />
							<div>
								<div class="text-[9px] text-zinc-400 uppercase">Max Loss (SL)</div>
								<div class="text-xs font-bold text-rose-400">
									-${riskAmountUsd.toFixed(2)} (-{riskPercent}%)
								</div>
							</div>
						</div>

						<div class="flex items-center gap-2">
							<TrendingUp class="h-4 w-4 shrink-0 text-emerald-400" />
							<div>
								<div class="text-[9px] text-zinc-400 uppercase">Target Gain (TP)</div>
								<div class="text-xs font-bold text-emerald-400">
									+${targetProfitUsd.toFixed(2)} (+{(riskPercent * calculatedRr).toFixed(1)}%)
								</div>
							</div>
						</div>
					</div>
				</div>

				<!-- Leverage Safety Recommendation -->
				<div
					class="flex items-center justify-between rounded-xl border p-3 font-mono text-xs {effectiveLeverage <=
					3
						? 'border-emerald-900/60 bg-emerald-950/20 text-emerald-300'
						: effectiveLeverage <= 8
							? 'border-amber-900/60 bg-amber-950/20 text-amber-300'
							: 'border-rose-900/60 bg-rose-950/20 text-rose-300'}"
				>
					<div class="flex items-center gap-2">
						{#if effectiveLeverage <= 3}
							<ShieldCheck class="h-4 w-4 text-emerald-400" />
						{:else}
							<AlertTriangle class="h-4 w-4 text-amber-400" />
						{/if}
						<div>
							<div class="text-[11px] font-bold">
								Effective Leverage: {effectiveLeverage.toFixed(1)}x
							</div>
							<div class="text-[9px] opacity-80">
								{#if effectiveLeverage <= 3}
									Swing Safe & Conservative (Recommended for holding > 1 day)
								{:else if effectiveLeverage <= 8}
									Moderate Intraday Leverage (Strict stop loss discipline required)
								{:else}
									High Leverage Warning: Risk of liquidation before SL if volatility spikes!
								{/if}
							</div>
						</div>
					</div>
				</div>
			</div>

			<!-- Modal Footer -->
			<div
				class="flex items-center justify-between border-t border-zinc-800 bg-zinc-950 px-5 py-3 font-mono text-[10px] text-zinc-500"
			>
				<span>Rule: Never risk > 2% equity on a single setup</span>
				<button
					onclick={() => (isOpen = false)}
					class="cursor-pointer rounded-lg bg-zinc-800 px-3 py-1.5 text-zinc-200 transition-colors hover:bg-zinc-700 hover:text-white"
				>
					Done
				</button>
			</div>
		</div>
	</div>
{/if}
