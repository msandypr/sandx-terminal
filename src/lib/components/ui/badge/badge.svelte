<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn } from '$lib/utils';

	type BadgeVariant = 'default' | 'secondary' | 'outline' | 'emerald' | 'rose' | 'amber' | 'sky';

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
		default: 'bg-[#2c2c2e] text-[#f5f5f7] border border-white/[0.08]',
		secondary: 'bg-white/[0.06] text-[#98989d] border border-white/[0.08]',
		outline: 'border border-white/[0.12] text-[#98989d]',
		emerald: 'bg-[#30d158]/15 text-[#30d158] border border-[#30d158]/25',
		rose: 'bg-[#ff453a]/15 text-[#ff453a] border border-[#ff453a]/25',
		amber: 'bg-[#ffd60a]/15 text-[#ffd60a] border border-[#ffd60a]/25',
		sky: 'bg-[#30d158]/15 text-[#5ee580] border border-[#30d158]/25'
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
