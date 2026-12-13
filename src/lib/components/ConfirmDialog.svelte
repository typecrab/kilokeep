<script lang="ts">
	import { prefersReducedMotion } from 'svelte/motion';
	import { fly } from 'svelte/transition';

	type Props = {
		open: boolean;
		title: string;
		message: string;
		items?: string[];
		confirmLabel?: string;
		onCancel: () => void;
		onConfirm: () => void;
	};

	let {
		open,
		title,
		message,
		items = [],
		confirmLabel = 'Continue',
		onCancel,
		onConfirm
	}: Props = $props();

	function handleKeydown(event: KeyboardEvent) {
		if (!open || event.key !== 'Escape') return;

		event.preventDefault();
		onCancel();
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
	<div class="confirm-scrim" role="presentation" onclick={onCancel}></div>
	<div
		class="confirm-dialog"
		role="alertdialog"
		aria-modal="true"
		aria-labelledby="confirm-title"
		transition:fly={{
			y: prefersReducedMotion.current ? 0 : 8,
			duration: prefersReducedMotion.current ? 0 : 160
		}}
	>
		<h2 id="confirm-title">{title}</h2>
		<p>{message}</p>

		{#if items.length}
			<ul>
				{#each items as item (item)}
					<li>{item}</li>
				{/each}
			</ul>
		{/if}

		<div class="confirm-actions">
			<button type="button" class="confirm-cancel" onclick={onCancel}>Cancel</button>
			<button type="button" class="confirm-primary" onclick={onConfirm}>{confirmLabel}</button>
		</div>
	</div>
{/if}

<style>
	.confirm-scrim {
		position: fixed;
		z-index: 130;
		inset: 0;
		background: rgba(0, 0, 0, 0.55);
		backdrop-filter: blur(4px);
		animation: confirm-fade 150ms ease;
	}

	@keyframes confirm-fade {
		from {
			opacity: 0;
		}
	}

	.confirm-dialog {
		position: fixed;
		z-index: 131;
		inset: 0;
		width: min(380px, calc(100vw - 40px));
		height: fit-content;
		margin: auto;
		padding: 22px;
		border: 1px solid var(--line);
		border-radius: 16px;
		background: var(--bg);
		box-shadow: var(--shadow-dialog);
	}

	.confirm-dialog h2 {
		color: var(--text);
		font-size: 15px;
		font-weight: 600;
	}

	.confirm-dialog p {
		margin-top: 8px;
		color: var(--text-muted);
		font-size: 12.5px;
		line-height: 1.6;
	}

	.confirm-dialog ul {
		margin: 8px 0 0;
		padding-left: 18px;
		color: var(--text-soft);
		font-size: 12.5px;
		line-height: 1.6;
	}

	.confirm-actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		margin-top: 20px;
	}

	.confirm-cancel,
	.confirm-primary {
		height: 34px;
		padding: 0 14px;
		border-radius: 8px;
		font-size: 12.5px;
		font-weight: 500;
		cursor: pointer;
		transition:
			opacity 140ms ease,
			background-color 140ms ease,
			color 140ms ease,
			transform 140ms ease;
	}

	.confirm-cancel {
		border: 1px solid var(--line);
		background: transparent;
		color: var(--text-soft);
	}

	.confirm-cancel:hover {
		background: var(--overlay-2);
		color: var(--text);
	}

	.confirm-primary {
		border: 1px solid var(--text);
		background: var(--text);
		color: var(--bg);
	}

	.confirm-primary:hover {
		opacity: 0.88;
	}

	.confirm-primary:active,
	.confirm-cancel:active {
		transform: scale(0.97);
	}

	.confirm-primary:focus-visible,
	.confirm-cancel:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 2px;
	}
</style>
