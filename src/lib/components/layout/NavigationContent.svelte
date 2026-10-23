<script lang="ts">
	import { LayoutDashboard, BookOpen, RadioTower, History, Settings, Bookmark, X, Plus } from 'lucide-svelte';
	import { page } from '$app/state';
	import { marketStore } from '$lib/stores/market.svelte';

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
	<!-- Nav Links -->
	<nav class="flex flex-col gap-1">
		<a
			href="/"
			onclick={onItemClick}
			class="flex items-center gap-2.5 rounded-lg px-3 py-2 text-left font-medium transition-colors {page.url.pathname === '/' ? 'bg-zinc-800 text-zinc-100 shadow-xs' : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'}"
		>
			<LayoutDashboard class="h-4 w-4 {page.url.pathname === '/' ? 'text-zinc-100' : 'text-zinc-400'}" />
			<span>Signal Terminal</span>
		</a>

		<a
			href="/guide"
			onclick={onItemClick}
			class="flex items-center gap-2.5 rounded-lg px-3 py-2 text-left font-medium transition-colors {page.url.pathname === '/guide' ? 'bg-zinc-800 text-zinc-100 shadow-xs' : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'}"
		>
			<BookOpen class="h-4 w-4 {page.url.pathname === '/guide' ? 'text-zinc-100' : 'text-zinc-400'}" />
			<span>User Guide</span>
			<span class="ml-auto rounded bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-mono font-medium text-sky-400 border border-sky-500/30">Docs</span>
		</a>

		<a
			href="/scanner"
			onclick={onItemClick}
			class="flex items-center gap-2.5 rounded-lg px-3 py-2 text-left font-medium transition-colors {page.url.pathname === '/scanner' ? 'bg-zinc-800 text-zinc-100 shadow-xs' : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'}"
		>
			<RadioTower class="h-4 w-4 {page.url.pathname === '/scanner' ? 'text-zinc-100' : 'text-zinc-400'}" />
			<span>Scanner</span>
			<span class="ml-auto rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-mono font-medium text-emerald-400 border border-emerald-500/30">Live</span>
		</a>

		<a
			href="/backtest"
			onclick={onItemClick}
			class="flex items-center gap-2.5 rounded-lg px-3 py-2 text-left font-medium transition-colors {page.url.pathname === '/backtest' ? 'bg-zinc-800 text-zinc-100 shadow-xs' : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'}"
		>
			<History class="h-4 w-4 {page.url.pathname === '/backtest' ? 'text-zinc-100' : 'text-zinc-400'}" />
			<span>Backtest</span>
		</a>

		<button
			onclick={onItemClick}
			class="flex items-center gap-2.5 rounded-lg px-3 py-2 text-left font-medium text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200 transition-colors"
		>
			<Settings class="h-4 w-4 text-zinc-400" />
			<span>Settings</span>
		</button>
	</nav>

	<div class="my-4 border-t border-zinc-800/80"></div>

	<!-- Watchlist Section -->
	<div class="flex flex-1 flex-col gap-2 min-h-0">
		<div class="flex items-center justify-between px-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
			<div class="flex items-center gap-1.5">
				<Bookmark class="h-3 w-3 text-zinc-400" />
				<span>Watchlist</span>
			</div>
			<div class="flex items-center gap-2">
				<span class="text-[9px] text-zinc-500">{marketStore.watchlist.length}</span>
				{#if onOpenSearch}
					<button
						onclick={onOpenSearch}
						class="flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] text-zinc-300 hover:text-white hover:bg-zinc-800 border border-zinc-700/60 transition-colors"
						title="Add pair"
					>
						<Plus class="h-2.5 w-2.5" /> Add
					</button>
				{/if}
			</div>
		</div>

		<div class="flex flex-1 flex-col gap-1.5 overflow-y-auto pr-0.5">
			{#each marketStore.watchlist as sym}
				{@const isActive = marketStore.symbol === sym}
				<div class="group flex items-center justify-between rounded-lg border px-2.5 py-2 transition-colors {isActive ? 'border-zinc-700 bg-zinc-800/70 text-zinc-100' : 'border-zinc-800/80 bg-zinc-900/30 text-zinc-300 hover:border-zinc-700 hover:bg-zinc-850'}"
				>
					<button
						onclick={() => handleSymbolSelect(sym)}
						class="flex-1 text-left flex items-center justify-between cursor-pointer"
					>
						<div>
							<div class="font-semibold text-xs font-mono {isActive ? 'text-zinc-100' : 'text-zinc-300'}">{sym}</div>
							<div class="text-[9px] text-zinc-500">Bybit Linear</div>
						</div>
						{#if isActive}
							<span class="rounded bg-zinc-700/80 px-1.5 py-0.5 text-[9px] font-mono font-medium text-zinc-200">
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
							class="opacity-0 group-hover:opacity-100 p-1 text-zinc-500 hover:text-rose-400 transition ml-1 cursor-pointer"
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
