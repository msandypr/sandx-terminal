<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn } from '$lib/utils';

	type BadgeVariant =
		| 'default'
		| 'secondary'
		| 'outline'
		| 'emerald'
		| 'rose'
		| 'amber'
		| 'sky';

	let {
		variant = 'default',
		class: className = '',
		children,
		...restProps
	}: HTMLAttributes<HTMLDivElement> & {
		variant?: BadgeVariant;
		children?: Snippet;
	} = $props();

	const variantStyles: Record<BadgeVariant, string> = {
		default: 'bg-zinc-800 text-zinc-200 border border-zinc-700/60',
		secondary: 'bg-zinc-900 text-zinc-300 border border-zinc-800',
		outline: 'border border-zinc-800 text-zinc-400',
		emerald: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30',
		rose: 'bg-rose-500/15 text-rose-400 border border-rose-500/30',
		amber: 'bg-amber-500/15 text-amber-400 border border-amber-500/30',
		sky: 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
	};
</script>

<div
	class={cn(
		'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium transition-colors',
		variantStyles[variant],
		className
	)}
	{...restProps}
>
	{@render children?.()}
</div>
