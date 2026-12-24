<script lang="ts">
	import {
		LayoutDashboard,
		CandlestickChart,
		Activity,
		Coins,
		BookOpen,
		RadioTower,
		History
	} from 'lucide-svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { marketStore } from '$lib/stores/market.svelte';

	let {
		onItemClick
	}: {
		onItemClick?: () => void;
	} = $props();

	const navLinkClass = (active: boolean) =>
		`flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a84ff] ${
			active ? 'bg-[#0a84ff] text-white' : 'text-[#d1d1d6] hover:bg-white/[0.06] hover:text-white'
		}`;
</script>

<div class="flex h-full flex-col text-[13px] text-[#d1d1d6]">
	<nav class="flex flex-col gap-0.5" aria-label="Menu utama">
		<span class="px-2.5 pt-1 pb-1.5 text-[11px] font-semibold tracking-tight text-[#8e8e93]">
			Utama
		</span>

		<a href={resolve('/')} onclick={onItemClick} class={navLinkClass(page.url.pathname === '/')}>
			<LayoutDashboard class="h-4 w-4 shrink-0" aria-hidden="true" />
			<span>Dashboard</span>
		</a>

		<a
			href={resolve('/chart')}
			onclick={onItemClick}
			class={navLinkClass(page.url.pathname === '/chart')}
		>
			<CandlestickChart class="h-4 w-4 shrink-0" aria-hidden="true" />
			<span>Crypto Chart</span>
		</a>

		<a
			href={resolve('/signals')}
			onclick={onItemClick}
			class={navLinkClass(page.url.pathname === '/signals')}
		>
			<Activity class="h-4 w-4 shrink-0" aria-hidden="true" />
			<span>Crypto Signal</span>
			{#if marketStore.signal && (marketStore.signal.direction === 'LONG' || marketStore.signal.direction === 'SHORT')}
				<span
					class="ml-auto rounded px-1.5 py-0.5 text-[10px] font-semibold tabular-nums {page.url
						.pathname === '/signals'
						? 'bg-white/20 text-white'
						: marketStore.signal.direction === 'LONG'
							? 'bg-[#30d158]/15 text-[#30d158]'
							: 'bg-[#ff453a]/15 text-[#ff453a]'}"
				>
					{marketStore.signal.direction}
				</span>
			{/if}
		</a>

		<a
			href={resolve('/gold')}
			onclick={onItemClick}
			class={navLinkClass(page.url.pathname === '/gold')}
		>
			<Coins
				class="h-4 w-4 shrink-0 {page.url.pathname === '/gold' ? 'text-white' : 'text-[#ffd60a]'}"
				aria-hidden="true"
			/>
			<span>Gold Chart</span>
			<span
				class="ml-auto rounded px-1.5 py-0.5 text-[10px] font-semibold {page.url.pathname ===
				'/gold'
					? 'bg-white/20 text-white'
					: 'bg-[#ffd60a]/12 text-[#ffd60a]'}"
			>
				XAU
			</span>
		</a>

		<span class="mt-4 px-2.5 pt-1 pb-1.5 text-[11px] font-semibold tracking-tight text-[#8e8e93]">
			Alat & Riset
		</span>

		<a
			href={resolve('/scanner')}
			onclick={onItemClick}
			class={navLinkClass(page.url.pathname === '/scanner')}
		>
			<RadioTower class="h-4 w-4 shrink-0" aria-hidden="true" />
			<span>Scanner</span>
			<span
				class="ml-auto text-[11px] font-medium {page.url.pathname === '/scanner'
					? 'text-white/80'
					: 'text-[#30d158]'}"
			>
				Live
			</span>
		</a>

		<a
			href={resolve('/backtest')}
			onclick={onItemClick}
			class={navLinkClass(page.url.pathname === '/backtest')}
		>
			<History class="h-4 w-4 shrink-0" aria-hidden="true" />
			<span>Backtest</span>
		</a>

		<a
			href={resolve('/guide')}
			onclick={onItemClick}
			class={navLinkClass(page.url.pathname === '/guide')}
		>
			<BookOpen class="h-4 w-4 shrink-0" aria-hidden="true" />
			<span>Panduan</span>
		</a>
	</nav>

	<div class="mt-auto border-t border-white/[0.08] pt-3">
		<div class="rounded-xl bg-[#1c1c1e] px-3 py-2.5 text-[11px] text-[#98989d]">
			<div class="flex items-center justify-between font-medium text-[#f5f5f7]">
				<span>Status Data</span>
				<span
					class="text-[10px] font-semibold {marketStore.wsStatus === 'CONNECTED'
						? 'text-[#30d158]'
						: marketStore.wsStatus === 'CONNECTING'
							? 'text-[#ffd60a]'
							: 'text-[#ff453a]'}"
				>
					{marketStore.wsStatus === 'CONNECTED'
						? 'Live'
						: marketStore.wsStatus === 'CONNECTING'
							? 'Sync'
							: 'Offline'}
				</span>
			</div>
			<p class="mt-1 text-[10px] leading-relaxed text-[#8e8e93]">
				{marketStore.symbol} · {marketStore.timeframe.toUpperCase()}
			</p>
		</div>
	</div>
</div>
