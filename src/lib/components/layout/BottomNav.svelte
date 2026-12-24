<script lang="ts">
	import {
		LayoutDashboard,
		CandlestickChart,
		Activity,
		Coins,
		LayoutGrid,
		RadioTower,
		History,
		BookOpen
	} from 'lucide-svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { marketStore } from '$lib/stores/market.svelte';
	import Sheet from '$lib/components/ui/sheet/sheet.svelte';

	let isMoreOpen = $state(false);

	let pathname = $derived(page.url.pathname);
	let isMoreActive = $derived(
		pathname === '/scanner' || pathname === '/backtest' || pathname === '/guide'
	);

	const tabClass = (active: boolean) =>
		`relative flex flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0a84ff] ${
			active ? 'text-[#0a84ff]' : 'text-[#8e8e93] active:text-[#f5f5f7]'
		}`;
</script>

<Sheet bind:isOpen={isMoreOpen} title="Alat & Riset">
	<div class="flex flex-col gap-2 text-[14px]">
		<a
			href={resolve('/scanner')}
			onclick={() => (isMoreOpen = false)}
			class="flex items-center gap-3 rounded-xl px-3 py-3 transition-colors {pathname === '/scanner'
				? 'bg-[#0a84ff] text-white'
				: 'bg-[#1c1c1e] text-[#f5f5f7] active:bg-[#2c2c2e]'}"
		>
			<RadioTower class="h-5 w-5 shrink-0" aria-hidden="true" />
			<div class="flex flex-1 items-center justify-between">
				<span class="font-medium">Scanner</span>
				<span
					class="text-[11px] font-semibold {pathname === '/scanner'
						? 'text-white/80'
						: 'text-[#30d158]'}"
				>
					Live
				</span>
			</div>
		</a>

		<a
			href={resolve('/backtest')}
			onclick={() => (isMoreOpen = false)}
			class="flex items-center gap-3 rounded-xl px-3 py-3 transition-colors {pathname ===
			'/backtest'
				? 'bg-[#0a84ff] text-white'
				: 'bg-[#1c1c1e] text-[#f5f5f7] active:bg-[#2c2c2e]'}"
		>
			<History class="h-5 w-5 shrink-0" aria-hidden="true" />
			<span class="font-medium">Backtest</span>
		</a>

		<a
			href={resolve('/guide')}
			onclick={() => (isMoreOpen = false)}
			class="flex items-center gap-3 rounded-xl px-3 py-3 transition-colors {pathname === '/guide'
				? 'bg-[#0a84ff] text-white'
				: 'bg-[#1c1c1e] text-[#f5f5f7] active:bg-[#2c2c2e]'}"
		>
			<BookOpen class="h-5 w-5 shrink-0" aria-hidden="true" />
			<span class="font-medium">Panduan</span>
		</a>

		<div class="mt-3 rounded-xl bg-[#1c1c1e] px-3.5 py-3 text-[12px] text-[#98989d]">
			<div class="flex items-center justify-between font-medium text-[#f5f5f7]">
				<span>Status Data</span>
				<span
					class="text-[11px] font-semibold {marketStore.wsStatus === 'CONNECTED'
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
			<p class="mt-1 text-[11px] text-[#8e8e93] tabular-nums">
				{marketStore.symbol} · {marketStore.timeframe.toUpperCase()}
				{#if marketStore.wsLatencyMs !== null}
					· {marketStore.wsLatencyMs}ms
				{/if}
			</p>
		</div>
	</div>
</Sheet>

<nav
	aria-label="Navigasi bawah"
	class="flex shrink-0 items-stretch border-t border-white/[0.08] bg-[#141416] px-1 pb-[env(safe-area-inset-bottom)] lg:hidden"
>
	<a
		href={resolve('/')}
		aria-current={pathname === '/' ? 'page' : undefined}
		class={tabClass(pathname === '/')}
	>
		<LayoutDashboard class="h-5 w-5" aria-hidden="true" />
		<span>Home</span>
	</a>

	<a
		href={resolve('/chart')}
		aria-current={pathname === '/chart' ? 'page' : undefined}
		class={tabClass(pathname === '/chart')}
	>
		<CandlestickChart class="h-5 w-5" aria-hidden="true" />
		<span>Crypto</span>
	</a>

	<a
		href={resolve('/signals')}
		aria-current={pathname === '/signals' ? 'page' : undefined}
		class={tabClass(pathname === '/signals')}
	>
		<span class="relative">
			<Activity class="h-5 w-5" aria-hidden="true" />
			{#if marketStore.signal && (marketStore.signal.direction === 'LONG' || marketStore.signal.direction === 'SHORT')}
				<span
					class="absolute -top-0.5 -right-1.5 h-2 w-2 rounded-full {marketStore.signal.direction ===
					'LONG'
						? 'bg-[#30d158]'
						: 'bg-[#ff453a]'}"
					aria-hidden="true"
				></span>
			{/if}
		</span>
		<span>Signal</span>
	</a>

	<a
		href={resolve('/gold')}
		aria-current={pathname === '/gold' ? 'page' : undefined}
		class="relative flex flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-medium transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-[#ffd60a] focus-visible:outline-none focus-visible:ring-inset {pathname ===
		'/gold'
			? 'text-[#ffd60a]'
			: 'text-[#8e8e93] active:text-[#f5f5f7]'}"
	>
		<Coins class="h-5 w-5" aria-hidden="true" />
		<span>Gold</span>
	</a>

	<button
		type="button"
		onclick={() => (isMoreOpen = true)}
		aria-expanded={isMoreOpen}
		class={tabClass(isMoreActive || isMoreOpen)}
	>
		<LayoutGrid class="h-5 w-5" aria-hidden="true" />
		<span>Lainnya</span>
	</button>
</nav>
