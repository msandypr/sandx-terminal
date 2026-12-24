<script lang="ts">
	import {
		CandlestickChart,
		Activity,
		BookOpen,
		RadioTower,
		History,
		Bookmark,
		X,
		Plus
	} from 'lucide-svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { marketStore } from '$lib/stores/market.svelte';
	import { EXCHANGE_META } from '$lib/types/market';

	let {
		onItemClick,
		onOpenSearch
	}: {
		onItemClick?: () => void;
		onOpenSearch?: () => void;
	} = $props();

	function handleSymbolSelect(sym: string) {
		marketStore.setSymbol(sym);
		onItemClick?.();
	}
</script>

<div class="flex h-full flex-col text-xs text-zinc-300">
	<nav class="flex flex-col gap-1">
		<span class="px-3 pb-1 text-[9px] font-semibold tracking-wider text-zinc-500 uppercase">
			Utama
		</span>

		<a
			href={resolve('/')}
			onclick={onItemClick}
			class="flex items-center gap-2.5 rounded-lg px-3 py-2 text-left font-medium transition-colors {page
				.url.pathname === '/'
				? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
				: 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'}"
		>
			<CandlestickChart
				class="h-4 w-4 {page.url.pathname === '/' ? 'text-emerald-400' : 'text-zinc-400'}"
			/>
			<span>Chart Pro</span>
		</a>

		<a
			href={resolve('/signals')}
			onclick={onItemClick}
			class="flex items-center gap-2.5 rounded-lg px-3 py-2 text-left font-medium transition-colors {page
				.url.pathname === '/signals'
				? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
				: 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'}"
		>
			<Activity
				class="h-4 w-4 {page.url.pathname === '/signals' ? 'text-emerald-400' : 'text-zinc-400'}"
			/>
			<span>Signal</span>
			{#if marketStore.signal && (marketStore.signal.direction === 'LONG' || marketStore.signal.direction === 'SHORT')}
				<span
					class="ml-auto rounded px-1.5 py-0.5 font-mono text-[9px] font-bold {marketStore.signal
						.direction === 'LONG'
						? 'bg-emerald-500/20 text-emerald-300'
						: 'bg-rose-500/20 text-rose-300'}"
				>
					{marketStore.signal.direction}
				</span>
			{/if}
		</a>

		<span class="mt-3 px-3 pb-1 text-[9px] font-semibold tracking-wider text-zinc-500 uppercase">
			Tools & Riset
		</span>

		<a
			href={resolve('/scanner')}
			onclick={onItemClick}
			class="flex items-center gap-2.5 rounded-lg px-3 py-2 text-left font-medium transition-colors {page
				.url.pathname === '/scanner'
				? 'bg-zinc-800 text-zinc-100 shadow-xs'
				: 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'}"
		>
			<RadioTower
				class="h-4 w-4 {page.url.pathname === '/scanner' ? 'text-zinc-100' : 'text-zinc-400'}"
			/>
			<span>Scanner</span>
			<span
				class="ml-auto rounded border border-emerald-500/30 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] font-medium text-emerald-400"
			>
				Live
			</span>
		</a>

		<a
			href={resolve('/backtest')}
			onclick={onItemClick}
			class="flex items-center gap-2.5 rounded-lg px-3 py-2 text-left font-medium transition-colors {page
				.url.pathname === '/backtest'
				? 'bg-zinc-800 text-zinc-100 shadow-xs'
				: 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'}"
		>
			<History
				class="h-4 w-4 {page.url.pathname === '/backtest' ? 'text-zinc-100' : 'text-zinc-400'}"
			/>
			<span>Backtest</span>
		</a>

		<a
			href={resolve('/guide')}
			onclick={onItemClick}
			class="flex items-center gap-2.5 rounded-lg px-3 py-2 text-left font-medium transition-colors {page
				.url.pathname === '/guide'
				? 'bg-zinc-800 text-zinc-100 shadow-xs'
				: 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'}"
		>
			<BookOpen
				class="h-4 w-4 {page.url.pathname === '/guide' ? 'text-zinc-100' : 'text-zinc-400'}"
			/>
			<span>User Guide</span>
			<span
				class="ml-auto rounded border border-sky-500/30 bg-sky-500/15 px-1.5 py-0.5 font-mono text-[9px] font-medium text-sky-400"
			>
				Docs
			</span>
		</a>
	</nav>

	<div class="my-4 border-t border-zinc-800/80"></div>

	<div class="flex min-h-0 flex-1 flex-col gap-2">
		<div
			class="flex items-center justify-between px-2 text-[10px] font-semibold tracking-wider text-zinc-400 uppercase"
		>
			<div class="flex items-center gap-1.5">
				<Bookmark class="h-3 w-3 text-zinc-400" />
				<span>Watchlist</span>
			</div>
			<div class="flex items-center gap-2">
				<span class="text-[9px] text-zinc-500">{marketStore.watchlist.length}</span>
				{#if onOpenSearch}
					<button
						onclick={onOpenSearch}
						class="flex cursor-pointer items-center gap-1 rounded border border-zinc-700/60 px-1.5 py-0.5 text-[9px] text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white"
						title="Add pair"
					>
						<Plus class="h-2.5 w-2.5" /> Add
					</button>
				{/if}
			</div>
		</div>

		<div class="flex flex-1 flex-col gap-1.5 overflow-y-auto pr-0.5">
			{#each marketStore.watchlist as sym (sym)}
				{@const isActive = marketStore.symbol === sym}
				<div
					class="group flex items-center justify-between rounded-lg border px-2.5 py-2 transition-colors {isActive
						? 'border-zinc-700 bg-zinc-800/70 text-zinc-100'
						: 'hover:bg-zinc-850 border-zinc-800/80 bg-zinc-900/30 text-zinc-300 hover:border-zinc-700'}"
				>
					<button
						onclick={() => handleSymbolSelect(sym)}
						class="flex flex-1 cursor-pointer items-center justify-between text-left"
					>
						<div>
							<div
								class="font-mono text-xs font-semibold {isActive
									? 'text-zinc-100'
									: 'text-zinc-300'}"
							>
								{sym}
							</div>
							<div class="text-[9px] text-zinc-500">
								{EXCHANGE_META[marketStore.exchange].label}
							</div>
						</div>
						{#if isActive}
							<span
								class="rounded bg-zinc-700/80 px-1.5 py-0.5 font-mono text-[9px] font-medium text-zinc-200"
							>
								ACTIVE
							</span>
						{/if}
					</button>

					{#if !isActive}
						<button
							onclick={(e) => {
								e.stopPropagation();
								marketStore.removeFromWatchlist(sym);
							}}
							class="ml-1 cursor-pointer p-1 text-zinc-500 opacity-0 transition group-hover:opacity-100 hover:text-rose-400"
							title="Remove from watchlist"
						>
							<X class="h-3 w-3" />
						</button>
					{/if}
				</div>
			{/each}
		</div>
	</div>
</div>
