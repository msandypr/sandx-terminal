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
	class={cn('flex flex-col space-y-1.5 border-b border-zinc-800/60 p-4', className)}
	{...restProps}
>
	{@render children?.()}
</div>
