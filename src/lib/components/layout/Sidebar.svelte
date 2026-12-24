<script lang="ts">
	import NavigationContent from './NavigationContent.svelte';

	let {
		onOpenSearch
	}: {
		onOpenSearch?: () => void;
	} = $props();
</script>

<aside class="hidden w-60 shrink-0 flex-col border-r border-zinc-800 bg-zinc-950 p-3 lg:flex">
	<NavigationContent {onOpenSearch} />
</aside>
