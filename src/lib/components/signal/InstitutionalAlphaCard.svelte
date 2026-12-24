<script lang="ts">
	import type { InstitutionalAlpha } from '$lib/types/market';
	import { ChevronDown } from 'lucide-svelte';
	import { formatPrice } from '$lib/utils';

	let {
		institutional = null
	}: {
		institutional?: InstitutionalAlpha | null;
	} = $props();

	let openRow = $state<string | null>(null);

	function toggle(key: string) {
		openRow = openRow === key ? null : key;
	}

	let rows = $derived.by(() => {
		const oi = institutional?.deltaOi;
		const div = institutional?.divergence;
		const sfp = institutional?.liquiditySweep;
		const fvg = institutional?.nearestFvg;

		let oiValue = 'Netral';
		let oiColor = 'text-[#98989d]';
		if (oi?.type === 'LONG_BUILDUP') {
			oiValue = `Posisi beli masuk (+${oi.deltaOiPercent}%)`;
			oiColor = 'text-[#30d158]';
		} else if (oi?.type === 'SHORT_COVERING') {
			oiValue = `Short covering (${oi.deltaOiPercent}%)`;
			oiColor = 'text-[#ffd60a]';
		} else if (oi?.type === 'SHORT_BUILDUP') {
			oiValue = `Posisi jual masuk (${oi.deltaOiPercent}%)`;
			oiColor = 'text-[#ff453a]';
		} else if (oi?.type === 'LONG_LIQUIDATION') {
			oiValue = `Likuidasi long (${oi.deltaOiPercent}%)`;
			oiColor = 'text-[#ffd60a]';
		}

		let divValue = 'Tidak ada';
		let divColor = 'text-[#98989d]';
		if (div?.type === 'HIDDEN_BULLISH') {
			divValue = 'Hidden naik';
			divColor = 'text-[#30d158]';
		} else if (div?.type === 'REGULAR_BULLISH') {
			divValue = 'Reguler naik';
			divColor = 'text-[#30d158]';
		} else if (div?.type === 'HIDDEN_BEARISH') {
			divValue = 'Hidden turun';
			divColor = 'text-[#ff453a]';
		} else if (div?.type === 'REGULAR_BEARISH') {
			divValue = 'Reguler turun';
			divColor = 'text-[#ff453a]';
		}

		let sfpValue = 'Tidak ada';
		let sfpColor = 'text-[#98989d]';
		if (sfp?.type === 'BULLISH_SFP') {
			sfpValue = sfp.sweepLevel ? `Sweep bawah $${formatPrice(sfp.sweepLevel)}` : 'Sweep bawah';
			sfpColor = 'text-[#30d158]';
		} else if (sfp?.type === 'BEARISH_SFP') {
			sfpValue = sfp.sweepLevel ? `Sweep atas $${formatPrice(sfp.sweepLevel)}` : 'Sweep atas';
			sfpColor = 'text-[#ff453a]';
		}

		return [
			{
				key: 'oi',
				label: 'Perubahan Open Interest',
				value: oiValue,
				color: oiColor,
				detail: oi?.description ?? 'Data Open Interest belum tersedia untuk pasar ini.'
			},
			{
				key: 'div',
				label: 'Divergensi RSI',
				value: divValue,
				color: divColor,
				detail: div?.description ?? 'Tidak ada perbedaan arah antara harga dan RSI saat ini.'
			},
			{
				key: 'sfp',
				label: 'Sweep likuiditas (SFP)',
				value: sfpValue,
				color: sfpColor,
				detail: sfp?.description ?? 'Tidak ada fakeout swing high atau swing low terbaru.'
			},
			{
				key: 'fvg',
				label: 'Fair Value Gap terdekat',
				value: fvg ? `$${formatPrice(fvg.bottom)} - $${formatPrice(fvg.top)}` : 'Tidak ada',
				color: fvg
					? fvg.type === 'BULLISH'
						? 'text-[#30d158]'
						: 'text-[#ff453a]'
					: 'text-[#98989d]',
				detail: fvg
					? `Celah ${fvg.type === 'BULLISH' ? 'naik' : 'turun'} yang belum terisi. Titik tengah 50% berada di $${formatPrice(fvg.midpoint)}.`
					: 'Tidak ada celah harga aktif yang belum terisi di dekat harga sekarang.'
			}
		];
	});
</script>

<section class="flex flex-col gap-3 rounded-[20px] border border-white/[0.06] bg-[#1c1c1e] p-5">
	<div class="flex flex-wrap items-baseline justify-between gap-2">
		<h2 class="text-[15px] font-semibold text-white">Order flow & zona likuiditas</h2>
		<span class="text-[12px] text-[#8e8e93]">Ketuk baris untuk penjelasan</span>
	</div>

	<div class="divide-y divide-white/[0.06] overflow-hidden rounded-2xl bg-[#141416]">
		{#each rows as row (row.key)}
			{@const expanded = openRow === row.key}
			<div>
				<button
					type="button"
					onclick={() => toggle(row.key)}
					aria-expanded={expanded}
					class="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-white/[0.03] focus-visible:ring-2 focus-visible:ring-[#0a84ff] focus-visible:outline-none focus-visible:ring-inset"
				>
					<span class="text-[13px] text-[#d1d1d6]">{row.label}</span>
					<span class="flex items-center gap-2">
						<span class="text-[13px] font-medium tabular-nums {row.color}">{row.value}</span>
						<ChevronDown
							class="h-3.5 w-3.5 shrink-0 text-[#636366] transition-transform duration-150 {expanded
								? 'rotate-180'
								: ''}"
							aria-hidden="true"
						/>
					</span>
				</button>

				{#if expanded}
					<div
						class="border-t border-white/[0.04] bg-[#19191c] px-4 py-3 text-[12px] leading-relaxed text-[#98989d]"
					>
						{row.detail}
					</div>
				{/if}
			</div>
		{/each}
	</div>

	{#if institutional?.session}
		<div class="flex items-center justify-between px-1 text-[12px] text-[#8e8e93]">
			<span>Sesi aktif</span>
			<span
				class="font-medium {institutional.session.isHighVolumeWindow
					? 'text-[#64d2ff]'
					: 'text-[#d1d1d6]'}"
			>
				{institutional.session.label}
			</span>
		</div>
	{/if}
</section>
