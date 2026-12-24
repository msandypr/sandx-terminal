<script lang="ts">
	import './layout.css';
	import { onMount, onDestroy } from 'svelte';
	import Topbar from '$lib/components/layout/Topbar.svelte';
	import Sidebar from '$lib/components/layout/Sidebar.svelte';
	import { marketStore } from '$lib/stores/market.svelte';

	let { children } = $props();

	onMount(() => {
		marketStore.fetchMarketData();
		marketStore.startLiveStream();
	});

	onDestroy(() => {
		marketStore.cleanup();
	});
</script>

<svelte:head>
	<title>SANDX — Institutional Crypto Intelligence</title>
</svelte:head>

<div
	class="flex h-screen w-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100 antialiased selection:bg-zinc-800 selection:text-white"
>
	<Topbar />

	<div class="flex flex-1 overflow-hidden">
		<Sidebar />

		<main class="flex-1 overflow-x-hidden overflow-y-auto p-2.5 sm:p-3.5 lg:p-4">
			{@render children()}
		</main>
	</div>
</div>
