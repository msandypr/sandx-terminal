<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn } from '$lib/utils';

	let {
		class: className = '',
		children,
		...restProps
	}: HTMLAttributes<HTMLDivElement> & {
		children?: Snippet;
	} = $props();
</script>

<div
	class={cn(
		'rounded-xl border border-zinc-800/80 bg-zinc-900/60 text-zinc-100 shadow-sm transition-all duration-150',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</div>
