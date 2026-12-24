<script lang="ts">
	import type { Snippet } from 'svelte';
	import { X } from 'lucide-svelte';

	let {
		isOpen = $bindable(false),
		title = '',
		children
	}: {
		isOpen: boolean;
		title?: string;
		children?: Snippet;
	} = $props();
</script>

{#if isOpen}
	<div
		class="animate-in fade-in fixed inset-0 z-50 flex bg-black/80 backdrop-blur-sm lg:hidden"
		onclick={(e) => {
			if (e.target === e.currentTarget) isOpen = false;
		}}
		onkeydown={(e) => {
			if (e.key === 'Escape') isOpen = false;
		}}
		role="dialog"
		tabindex="-1"
		aria-modal="true"
	>
		<div
			class="animate-in slide-in-from-left relative flex h-full w-4/5 max-w-xs flex-col border-r border-zinc-800 bg-zinc-950 p-4 text-xs text-zinc-200 shadow-2xl duration-200"
		>
			<div class="flex items-center justify-between border-b border-zinc-800 pb-3">
				<div class="flex items-center gap-2">
					<img src="/sandx-logo.png" alt="SANDX" class="h-6 w-auto shrink-0 object-contain" />
					<span class="font-mono font-semibold tracking-wide text-zinc-100"
						>{title || 'SANDX MENU'}</span
					>
				</div>
				<button
					onclick={() => (isOpen = false)}
					class="rounded p-1 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
					aria-label="Close menu"
				>
					<X class="h-4 w-4" />
				</button>
			</div>

			<div class="flex-1 overflow-y-auto py-3">
				{@render children?.()}
			</div>
		</div>
	</div>
{/if}
