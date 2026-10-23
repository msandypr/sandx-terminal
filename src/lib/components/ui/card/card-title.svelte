<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn } from '$lib/utils';

	let {
		class: className = '',
		children,
		...restProps
	}: HTMLAttributes<HTMLHeadingElement> & {
		children?: Snippet;
	} = $props();
</script>

<h3
	class={cn('text-xs font-semibold tracking-wider text-zinc-200 uppercase', className)}
	{...restProps}
>
	{@render children?.()}
</h3>
