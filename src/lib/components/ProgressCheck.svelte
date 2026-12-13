<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import { tooltip } from '../tooltip';

	type Props = {
		progress: number;
		label: string;
		tooltipText?: string;
		large?: boolean;
		onpointerdown?: (event: PointerEvent) => void;
		onclick?: (event: MouseEvent) => void;
		onkeydown?: (event: KeyboardEvent) => void;
	};

	let {
		progress,
		label,
		tooltipText = '',
		large = false,
		onpointerdown,
		onclick,
		onkeydown
	}: Props = $props();
</script>

<button
	type="button"
	class="task-check"
	class:large
	class:has-progress={progress > 0}
	role="checkbox"
	aria-checked={progress >= 100 ? 'true' : progress > 0 ? 'mixed' : 'false'}
	aria-label={label}
	use:tooltip={tooltipText}
	{onpointerdown}
	{onclick}
	{onkeydown}
>
	<span class="check-fill" style="height: {progress}%"></span>
	{#if progress >= 100}
		<Check size={large ? 13 : 12} strokeWidth={3} aria-hidden="true" />
	{/if}
</button>

<style>
	.task-check {
		position: relative;
		display: grid;
		flex: none;
		place-items: center;
		overflow: hidden;
		width: 18px;
		height: 18px;
		margin-top: 2px;
		padding: 0;
		border: 1px solid var(--line-strong);
		border-radius: 5px;
		background: transparent;
		color: var(--bg);
		cursor: pointer;
		touch-action: none;
		transition:
			border-color 160ms ease,
			transform 160ms ease;
	}

	.task-check:hover {
		border-color: var(--text-muted);
	}

	.task-check:active {
		transform: scale(0.9);
	}

	.task-check.has-progress {
		border-color: var(--text-muted);
	}

	.task-check.large {
		width: 22px;
		height: 22px;
		margin-top: 3px;
		border-radius: 6px;
	}

	.check-fill {
		position: absolute;
		right: 0;
		bottom: 0;
		left: 0;
		border-radius: 2px;
		background: var(--text);
		transition: height 220ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.task-check.large .check-fill {
		border-radius: 3px;
	}

	.task-check:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 2px;
	}
</style>
