<script lang="ts">
	import ArrowBigUpDash from '@lucide/svelte/icons/arrow-big-up-dash';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import Command from '@lucide/svelte/icons/command';
	import Option from '@lucide/svelte/icons/option';
	import { tooltip } from '../tooltip';

	type Props = {
		value: string;
	};

	let { value }: Props = $props();

	type KeyIcon = typeof ChevronUp;

	const icons: Record<string, { icon: KeyIcon; label: string }> = {
		ctrl: { icon: ChevronUp, label: 'Control' },
		control: { icon: ChevronUp, label: 'Control' },
		shift: { icon: ArrowBigUpDash, label: 'Shift' },
		cmd: { icon: Command, label: 'Command' },
		command: { icon: Command, label: 'Command' },
		meta: { icon: Command, label: 'Command' },
		alt: { icon: Option, label: 'Alt' },
		option: { icon: Option, label: 'Option' }
	};

	const glyphs: Record<string, string> = {
		space: 'Space',
		esc: 'Esc',
		escape: 'Esc',
		enter: 'Enter',
		return: 'Enter',
		tab: 'Tab',
		backspace: 'Delete',
		delete: 'Delete'
	};

	const entry = $derived(icons[value.toLowerCase()] ?? null);
	const label = $derived(
		glyphs[value.toLowerCase()] ??
			(value.length === 1 ? value.toUpperCase() : value.charAt(0).toUpperCase() + value.slice(1))
	);
</script>

<span class="keycap" class:is-icon={!!entry} aria-label={entry?.label} use:tooltip={entry?.label}>
	{#if entry}
		{@const Icon = entry.icon}
		<Icon size={11} strokeWidth={2} aria-hidden="true" />
	{:else}
		{label}
	{/if}
</span>

<style>
	.keycap {
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		min-width: 20px;
		height: 22px;
		padding: 0 6px;
		border: 1px solid var(--line-strong);
		border-radius: 5px;
		background: var(--overlay-1);
		color: var(--text-faint);
		font-family: var(--font);
		font-size: 10.5px;
		line-height: 1;
	}

	.keycap.is-icon {
		padding: 0 5px;
		color: var(--text-muted);
	}
</style>
