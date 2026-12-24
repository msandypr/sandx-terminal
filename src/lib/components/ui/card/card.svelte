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
		'rounded-2xl border border-white/[0.08] bg-[#1c1c1e] text-[#f5f5f7] transition-colors duration-150',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</div>
