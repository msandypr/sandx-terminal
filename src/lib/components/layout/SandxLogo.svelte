<script lang="ts">
	let {
		className = 'h-7 sm:h-8'
	}: {
		className?: string;
	} = $props();
</script>

<img
	src="/sandx-terminal-logo.png?v=3"
	alt="SANDX Terminal"
	class="{className} w-auto shrink-0 rounded-md bg-black object-contain select-none"
/>
