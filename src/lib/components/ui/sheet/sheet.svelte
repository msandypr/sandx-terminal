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
		class="fixed inset-0 z-50 flex bg-black/60 lg:hidden"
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
			class="relative flex h-full w-4/5 max-w-xs flex-col border-r border-white/[0.1] bg-[#141416] p-4 text-xs text-[#f5f5f7] shadow-2xl"
		>
			<div class="flex items-center justify-between border-b border-white/[0.08] pb-3">
				<div class="flex items-center gap-2.5">
					<img src="/sandx-logo.png" alt="SANDX" class="h-6 w-auto shrink-0 object-contain" />
					<span class="text-sm font-semibold tracking-tight text-[#f5f5f7]">
						{title || 'SANDX'}
					</span>
				</div>
				<button
					type="button"
					onclick={() => (isOpen = false)}
					class="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.08] text-[#98989d] transition-colors hover:bg-white/[0.14] hover:text-white focus-visible:ring-2 focus-visible:ring-[#30d158] focus-visible:outline-none"
					aria-label="Tutup menu"
				>
					<X class="h-4 w-4" aria-hidden="true" />
				</button>
			</div>

			<div class="flex-1 overflow-y-auto py-3">
				{@render children?.()}
			</div>
		</div>
	</div>
{/if}
