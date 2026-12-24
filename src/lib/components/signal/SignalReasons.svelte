<script lang="ts">
	import type { Signal } from '$lib/types/signal';
	import { marketStore } from '$lib/stores/market.svelte';
	import { EXCHANGE_META, type DerivativesData } from '$lib/types/market';
	import { CheckCircle2, AlertTriangle } from 'lucide-svelte';
	import { formatPrice } from '$lib/utils';

	let {
		signal = null,
		derivatives = null
	}: {
		signal: Signal | null;
		derivatives: DerivativesData | null;
	} = $props();

	let fundingRatePct = $derived(
		derivatives ? (derivatives.fundingRate * 100).toFixed(4) : '0.0000'
	);

	let formattedOI = $derived(
		derivatives ? `$${(derivatives.openInterestValue / 1_000_000_000).toFixed(2)}B` : 'N/A'
	);
</script>

<div class="grid grid-cols-1 gap-4 lg:grid-cols-12">
	<!-- Reasons & Risks -->
	<section
		class="flex flex-col gap-4 rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-5 lg:col-span-7"
	>
		<h2 class="text-[15px] font-semibold text-white">Alasan & hal yang perlu diwaspadai</h2>

		<div class="flex flex-col gap-2">
			<span class="text-[12px] font-medium text-[#30d158]">Mendukung</span>
			{#if signal && signal.reasons.length > 0}
				<ul
					class="flex flex-col gap-2 rounded-2xl bg-[#141416] p-3.5 text-[13px] leading-snug text-[#d1d1d6]"
				>
					{#each signal.reasons as reason, idx (`${idx}-${reason}`)}
						<li class="flex items-start gap-2.5">
							<CheckCircle2 class="mt-0.5 h-4 w-4 shrink-0 text-[#30d158]" aria-hidden="true" />
							<span>{reason}</span>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="rounded-2xl bg-[#141416] px-4 py-3 text-[13px] text-[#8e8e93]">
					Belum ada pemicu spesifik aktif.
				</p>
			{/if}
		</div>

		<div class="flex flex-col gap-2">
			<span class="text-[12px] font-medium text-[#ffd60a]">Perlu diwaspadai</span>
			{#if signal && signal.risks.length > 0}
				<ul
					class="flex flex-col gap-2 rounded-2xl bg-[#141416] p-3.5 text-[13px] leading-snug text-[#d1d1d6]"
				>
					{#each signal.risks as risk, idx (`${idx}-${risk}`)}
						<li class="flex items-start gap-2.5">
							<AlertTriangle class="mt-0.5 h-4 w-4 shrink-0 text-[#ffd60a]" aria-hidden="true" />
							<span>{risk}</span>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="rounded-2xl bg-[#141416] px-4 py-3 text-[13px] text-[#8e8e93]">
					Tidak ada peringatan risiko besar saat ini.
				</p>
			{/if}
		</div>
	</section>

	<!-- Market & Derivatives Grouped List -->
	<section
		class="flex flex-col gap-3 rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-5 lg:col-span-5"
	>
		<div class="flex flex-wrap items-baseline justify-between gap-2">
			<h2 class="text-[15px] font-semibold text-white">Data pasar</h2>
			<span class="text-[12px] text-[#8e8e93]">{EXCHANGE_META[marketStore.exchange].label}</span>
		</div>

		<div class="divide-y divide-white/[0.06] rounded-2xl bg-[#141416] px-4 text-[13px]">
			<div class="flex items-center justify-between py-3">
				<span class="text-[#98989d]">Open Interest</span>
				<span class="font-medium text-white tabular-nums">{formattedOI}</span>
			</div>
			<div class="flex items-center justify-between py-3">
				<span class="text-[#98989d]">Funding rate (8 jam)</span>
				<span
					class="font-medium tabular-nums {derivatives && derivatives.fundingRate > 0.0003
						? 'text-[#ffd60a]'
						: derivatives && derivatives.fundingRate < 0
							? 'text-[#30d158]'
							: 'text-white'}"
				>
					{fundingRatePct}%
				</span>
			</div>
			<div class="flex items-center justify-between py-3">
				<span class="text-[#98989d]">Mark price</span>
				<span class="font-medium text-white tabular-nums">
					${formatPrice(derivatives?.markPrice)}
				</span>
			</div>
			<div class="flex items-center justify-between py-3">
				<span class="text-[#98989d]">Rentang 24 jam</span>
				<span class="font-medium text-white tabular-nums">
					${formatPrice(derivatives?.low24h)} - ${formatPrice(derivatives?.high24h)}
				</span>
			</div>
			<div class="flex items-center justify-between py-3">
				<span class="text-[#98989d]">Rezim pasar</span>
				<span
					class="font-medium {signal?.regime === 'TRENDING_BULL'
						? 'text-[#30d158]'
						: signal?.regime === 'TRENDING_BEAR'
							? 'text-[#ff453a]'
							: 'text-[#d1d1d6]'}"
				>
					{signal?.regime === 'TRENDING_BULL'
						? 'Tren naik'
						: signal?.regime === 'TRENDING_BEAR'
							? 'Tren turun'
							: signal?.regime === 'RANGING'
								? 'Sideways'
								: signal?.regime === 'HIGH_VOLATILITY'
									? 'Volatilitas tinggi'
									: signal?.regime === 'LOW_VOLATILITY'
										? 'Volatilitas rendah'
										: 'Menganalisis'}
				</span>
			</div>
		</div>
	</section>
</div>
