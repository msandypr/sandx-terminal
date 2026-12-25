<script lang="ts">
	import './layout.css';
	import { onMount, onDestroy } from 'svelte';
	import Topbar from '$lib/components/layout/Topbar.svelte';
	import Sidebar from '$lib/components/layout/Sidebar.svelte';
	import BottomNav from '$lib/components/layout/BottomNav.svelte';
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
	<title>SANDX Terminal</title>
</svelte:head>

<div
	class="flex h-dvh w-screen flex-col overflow-hidden bg-black text-[#f5f5f7] antialiased selection:bg-[#30d158]/30 selection:text-white"
>
	<Topbar />

	<div class="flex min-h-0 flex-1 overflow-hidden">
		<Sidebar />

		<main class="min-w-0 flex-1 overflow-x-hidden overflow-y-auto p-2.5 sm:p-4">
			{@render children()}
		</main>
	</div>

	<BottomNav />
</div>
