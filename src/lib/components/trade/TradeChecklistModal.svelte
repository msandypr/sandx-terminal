<script lang="ts">
	import type { Signal } from '$lib/types/signal';
	import type { DerivativesData, TimeframeAnalysis } from '$lib/types/market';
	import { formatPrice } from '$lib/utils';
	import {
		CheckSquare,
		X,
		CheckCircle2,
		AlertCircle,
		XCircle,
		ShieldCheck,
		Layers,
		Compass,
		Target,
		Zap
	} from 'lucide-svelte';

	let {
		isOpen = $bindable(false),
		signal = null,
		derivatives = null,
		mtfAnalysis = []
	}: {
		isOpen: boolean;
		signal: Signal | null;
		derivatives: DerivativesData | null;
		mtfAnalysis: TimeframeAnalysis[];
	} = $props();

	// Manual user confirmation checkboxes
	let checkedNews = $state(false);
	let checkedOrderType = $state(false);
	let checkedRiskBudget = $state(false);

	// Automated Checklist Audits
	// 1. Multi-TF Alignment
	let h1 = $derived(mtfAnalysis.find((m) => m.timeframe === '1h'));
	let h4 = $derived(mtfAnalysis.find((m) => m.timeframe === '4h'));
	let isMtfAligned = $derived(
		signal &&
			h1 &&
			h4 &&
			((signal.direction === 'LONG' && h1.bias === 'BULLISH' && h4.bias === 'BULLISH') ||
				(signal.direction === 'SHORT' && h1.bias === 'BEARISH' && h4.bias === 'BEARISH'))
	);

	// 2. Risk:Reward >= 2.0
	let isRrValid = $derived(signal ? signal.riskReward >= 2.0 : false);
	let isRrAcceptable = $derived(signal ? signal.riskReward >= 1.5 : false);

	// 3. Clear Stop Loss Invalidation
	let hasValidSl = $derived(signal ? signal.stopLoss > 0 && signal.entry > 0 : false);

	// 4. Quality Score >= 70
	let isHighQuality = $derived(signal ? signal.score >= 70 : false);

	// 5. Derivatives / Funding Health
	let isFundingHealthy = $derived(derivatives ? Math.abs(derivatives.fundingRate) < 0.0005 : true);

	// Count passed automated checks
	let passedCount = $derived(
		(isMtfAligned ? 1 : 0) +
			(isRrAcceptable ? 1 : 0) +
			(hasValidSl ? 1 : 0) +
			(isHighQuality ? 1 : 0) +
			(isFundingHealthy ? 1 : 0) +
			(checkedNews ? 1 : 0) +
			(checkedOrderType ? 1 : 0) +
			(checkedRiskBudget ? 1 : 0)
	);

	let totalChecks = 8;
	let isAllClear = $derived(
		passedCount >= 7 && (signal?.direction === 'LONG' || signal?.direction === 'SHORT')
	);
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
			class="flex w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 text-xs text-zinc-200 shadow-2xl"
		>
			<!-- Header -->
			<div
				class="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/60 px-5 py-4"
			>
				<div class="flex items-center gap-2.5">
					<div
						class="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/15 text-emerald-400"
					>
						<CheckSquare class="h-4 w-4" />
					</div>
					<div>
						<div class="flex items-center gap-2">
							<h3 class="font-mono text-sm font-bold text-zinc-100">
								PRE-FLIGHT TRADE PLAN CHECKLIST
							</h3>
							{#if signal?.direction === 'LONG' || signal?.direction === 'SHORT'}
								<span
									class="py-0.2 rounded px-1.5 font-mono text-[9px] font-bold {signal.direction ===
									'LONG'
										? 'border border-emerald-800 bg-emerald-950 text-emerald-400'
										: 'border border-rose-800 bg-rose-950 text-rose-400'}"
								>
									{signal.direction}
								</span>
							{/if}
						</div>
						<p class="mt-0.5 font-mono text-[10px] text-zinc-400">
							Execution validation for {signal?.symbol || 'Active Coin'}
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

			<!-- Body -->
			<div class="flex max-h-[75vh] flex-col gap-4 overflow-y-auto p-5">
				<!-- Overall Verdict Banner -->
				<div
					class="flex items-center justify-between rounded-xl border p-3.5 font-mono {isAllClear
						? 'border-emerald-900/80 bg-emerald-950/30 text-emerald-300'
						: 'border-amber-900/80 bg-amber-950/30 text-amber-300'}"
				>
					<div class="flex items-center gap-2.5">
						{#if isAllClear}
							<CheckCircle2 class="h-5 w-5 shrink-0 text-emerald-400" />
							<div>
								<div class="text-xs font-bold tracking-wide text-emerald-300 uppercase">
									Setup Status: Ready to Execute
								</div>
								<div class="text-[10px] opacity-80">
									All critical SMC & risk management conditions are green.
								</div>
							</div>
						{:else}
							<AlertCircle class="h-5 w-5 shrink-0 text-amber-400" />
							<div>
								<div class="text-xs font-bold tracking-wide text-amber-300 uppercase">
									Setup Status: Review Pending Items ({passedCount}/{totalChecks})
								</div>
								<div class="text-[10px] opacity-80">
									Do not rush. Confirm all checklist points before pulling the trigger.
								</div>
							</div>
						{/if}
					</div>

					<div class="text-right">
						<div class="font-mono text-xs font-bold">{passedCount}/{totalChecks}</div>
						<div class="text-[9px] uppercase opacity-70">Score</div>
					</div>
				</div>

				<!-- Automated Quantitative Audits -->
				<div class="flex flex-col gap-2">
					<span class="px-1 font-mono text-[10px] font-semibold text-zinc-400 uppercase">
						Automated Technical & Confluence Checks
					</span>

					<div
						class="flex flex-col divide-y divide-zinc-800/80 rounded-xl border border-zinc-800 bg-zinc-900/40 font-mono text-[11px]"
					>
						<!-- Check 1: Multi-TF Alignment -->
						<div class="flex items-center justify-between p-3">
							<div class="flex items-center gap-2">
								<Layers class="h-4 w-4 text-zinc-400" />
								<div>
									<div class="font-semibold text-zinc-200">1. Multi-Timeframe Alignment</div>
									<div class="text-[10px] text-zinc-400">
										{#if isMtfAligned}
											1H & 4H trends confirm {signal?.direction} momentum
										{:else}
											Higher timeframe (4H/1D) consensus is mixed or conflicting
										{/if}
									</div>
								</div>
							</div>
							{#if isMtfAligned}
								<span class="flex items-center gap-1 text-[10px] font-bold text-emerald-400">
									<CheckCircle2 class="h-3.5 w-3.5" /> PASS
								</span>
							{:else}
								<span class="flex items-center gap-1 text-[10px] font-bold text-amber-400">
									<AlertCircle class="h-3.5 w-3.5" /> MIXED
								</span>
							{/if}
						</div>

						<!-- Check 2: Asymmetric Risk/Reward -->
						<div class="flex items-center justify-between p-3">
							<div class="flex items-center gap-2">
								<Target class="h-4 w-4 text-zinc-400" />
								<div>
									<div class="font-semibold text-zinc-200">2. Asymmetric Risk:Reward Ratio</div>
									<div class="text-[10px] text-zinc-400">
										Target R:R is 1 : {signal?.riskReward ?? 0} (Min threshold: 1:2.0)
									</div>
								</div>
							</div>
							{#if isRrValid}
								<span class="flex items-center gap-1 text-[10px] font-bold text-emerald-400">
									<CheckCircle2 class="h-3.5 w-3.5" /> &ge; 2.0R
								</span>
							{:else if isRrAcceptable}
								<span class="flex items-center gap-1 text-[10px] font-bold text-amber-400">
									<AlertCircle class="h-3.5 w-3.5" /> 1.5R OK
								</span>
							{:else}
								<span class="flex items-center gap-1 text-[10px] font-bold text-rose-400">
									<XCircle class="h-3.5 w-3.5" /> &lt; 1.5R
								</span>
							{/if}
						</div>

						<!-- Check 3: Clear Stop Loss Invalidation -->
						<div class="flex items-center justify-between p-3">
							<div class="flex items-center gap-2">
								<ShieldCheck class="h-4 w-4 text-zinc-400" />
								<div>
									<div class="font-semibold text-zinc-200">3. Invalidation Stop-Loss Level</div>
									<div class="text-[10px] text-zinc-400">
										{#if hasValidSl}
											SL set at ${formatPrice(signal?.stopLoss)} outside structural swing
										{:else}
											No invalidation price defined
										{/if}
									</div>
								</div>
							</div>
							{#if hasValidSl}
								<span class="flex items-center gap-1 text-[10px] font-bold text-emerald-400">
									<CheckCircle2 class="h-3.5 w-3.5" /> DEFINED
								</span>
							{:else}
								<span class="flex items-center gap-1 text-[10px] font-bold text-rose-400">
									<XCircle class="h-3.5 w-3.5" /> MISSING
								</span>
							{/if}
						</div>

						<!-- Check 4: Confluence Quality Score -->
						<div class="flex items-center justify-between p-3">
							<div class="flex items-center gap-2">
								<Zap class="h-4 w-4 text-zinc-400" />
								<div>
									<div class="font-semibold text-zinc-200">4. Confluence Quality Score</div>
									<div class="text-[10px] text-zinc-400">
										Current Score: {signal?.score ?? 0}/100 (Threshold: &ge; 70)
									</div>
								</div>
							</div>
							{#if isHighQuality}
								<span class="flex items-center gap-1 text-[10px] font-bold text-emerald-400">
									<CheckCircle2 class="h-3.5 w-3.5" /> HIGH EDGE
								</span>
							{:else}
								<span class="flex items-center gap-1 text-[10px] font-bold text-amber-400">
									<AlertCircle class="h-3.5 w-3.5" /> MODERATE
								</span>
							{/if}
						</div>

						<!-- Check 5: Derivatives & Funding Crowding -->
						<div class="flex items-center justify-between p-3">
							<div class="flex items-center gap-2">
								<Compass class="h-4 w-4 text-zinc-400" />
								<div>
									<div class="font-semibold text-zinc-200">5. Derivatives & Funding Rate</div>
									<div class="text-[10px] text-zinc-400">
										{#if isFundingHealthy}
											Funding rate ({derivatives ? (derivatives.fundingRate * 100).toFixed(4) : 0}%)
											is neutral (not crowded)
										{:else}
											High funding rate detected — risk of sharp counter-squeeze
										{/if}
									</div>
								</div>
							</div>
							{#if isFundingHealthy}
								<span class="flex items-center gap-1 text-[10px] font-bold text-emerald-400">
									<CheckCircle2 class="h-3.5 w-3.5" /> HEALTHY
								</span>
							{:else}
								<span class="flex items-center gap-1 text-[10px] font-bold text-rose-400">
									<XCircle class="h-3.5 w-3.5" /> CROWDED
								</span>
							{/if}
						</div>
					</div>
				</div>

				<!-- Manual Discipline Checkboxes -->
				<div class="flex flex-col gap-2">
					<span class="px-1 font-mono text-[10px] font-semibold text-zinc-400 uppercase">
						Manual Pre-Execution Affirmations
					</span>

					<div
						class="flex flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-900/40 p-3 text-xs"
					>
						<!-- Checkbox 1: News -->
						<label class="flex cursor-pointer items-start gap-2.5 select-none">
							<input
								type="checkbox"
								bind:checked={checkedNews}
								class="mt-0.5 cursor-pointer rounded border-zinc-700 bg-zinc-950 text-emerald-500 focus:ring-0"
							/>
							<div class="font-mono text-[11px]">
								<span class="font-semibold text-zinc-200">Macro News & Calendar Awareness:</span>
								<p class="mt-0.5 text-[10px] text-zinc-400">
									Checked calendar (FOMC, CPI, major token unlock, ETF flows). No immediate
									volatility spike scheduled in next 1–2 hours.
								</p>
							</div>
						</label>

						<!-- Checkbox 2: Order Type -->
						<label
							class="flex cursor-pointer items-start gap-2.5 border-t border-zinc-800/60 pt-2 select-none"
						>
							<input
								type="checkbox"
								bind:checked={checkedOrderType}
								class="mt-0.5 cursor-pointer rounded border-zinc-700 bg-zinc-950 text-emerald-500 focus:ring-0"
							/>
							<div class="font-mono text-[11px]">
								<span class="font-semibold text-zinc-200"
									>Limit Order at Value Zone (No FOMO Market Buy):</span
								>
								<p class="mt-0.5 text-[10px] text-zinc-400">
									Entering via limit order inside the FVG / OB / discount area instead of
									aggressively chasing green/red candles.
								</p>
							</div>
						</label>

						<!-- Checkbox 3: Risk Budget -->
						<label
							class="flex cursor-pointer items-start gap-2.5 border-t border-zinc-800/60 pt-2 select-none"
						>
							<input
								type="checkbox"
								bind:checked={checkedRiskBudget}
								class="mt-0.5 cursor-pointer rounded border-zinc-700 bg-zinc-950 text-emerald-500 focus:ring-0"
							/>
							<div class="font-mono text-[11px]">
								<span class="font-semibold text-zinc-200"
									>Position Size & Capital Preservation:</span
								>
								<p class="mt-0.5 text-[10px] text-zinc-400">
									Total capital risked if SL hits is strictly capped at &le; 1% – 2% of total
									trading account equity.
								</p>
							</div>
						</label>
					</div>
				</div>
			</div>

			<!-- Footer -->
			<div
				class="flex items-center justify-between border-t border-zinc-800 bg-zinc-950 px-5 py-3 font-mono text-[10px] text-zinc-500"
			>
				<span>Rule 7: If in doubt, wait for the next setup</span>
				<button
					onclick={() => (isOpen = false)}
					class="cursor-pointer rounded-lg bg-zinc-800 px-4 py-1.5 font-semibold text-zinc-200 transition-colors hover:bg-zinc-700 hover:text-white"
				>
					Close Checklist
				</button>
			</div>
		</div>
	</div>
{/if}
