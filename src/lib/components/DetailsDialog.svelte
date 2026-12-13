<script lang="ts">
	import Calendar from '@lucide/svelte/icons/calendar';
	import FileText from '@lucide/svelte/icons/file-text';
	import SquareCheckBig from '@lucide/svelte/icons/square-check-big';
	import X from '@lucide/svelte/icons/x';
	import { prefersReducedMotion } from 'svelte/motion';
	import { fly } from 'svelte/transition';
	import { formatWhen } from '../dates';
	import { tooltip } from '../tooltip';
	import type { Note, NoteKind } from '../types';

	type Props = {
		note: Note | null;
		onClose: () => void;
	};

	let { note, onClose }: Props = $props();

	const KIND_LABEL: Record<NoteKind, string> = {
		note: 'Note',
		task: 'Task',
		event: 'Event'
	};

	const KindIcon = $derived(
		note?.kind === 'task' ? SquareCheckBig : note?.kind === 'event' ? Calendar : FileText
	);

	function handleKeydown(event: KeyboardEvent) {
		if (!note || event.key !== 'Escape') return;

		event.preventDefault();
		onClose();
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if note}
	<div class="details-scrim" role="presentation" onclick={onClose}></div>
	<div
		class="details-dialog"
		role="dialog"
		aria-modal="true"
		aria-labelledby="details-title"
		transition:fly={{
			y: prefersReducedMotion.current ? 0 : 8,
			duration: prefersReducedMotion.current ? 0 : 160
		}}
	>
		<header class="details-head">
			<span class="details-kind">
				<KindIcon size={14} strokeWidth={1.75} aria-hidden="true" />
				{KIND_LABEL[note.kind]}
			</span>
			<button
				type="button"
				class="details-close"
				aria-label="Close details"
				use:tooltip={'Close details'}
				onclick={onClose}
			>
				<X size={14} strokeWidth={2} aria-hidden="true" />
			</button>
		</header>

		<h2 id="details-title">{note.title || `Untitled ${note.kind}`}</h2>

		<dl class="details-grid">
			<div>
				<dt>{KIND_LABEL[note.kind]} ID</dt>
				<dd class="details-id">{note.id}</dd>
			</div>
			<div>
				<dt>Updated</dt>
				<dd>{formatWhen(note.updated)}</dd>
			</div>
			<div>
				<dt>Tags</dt>
				<dd>{note.tags.length ? note.tags.join(', ') : 'None'}</dd>
			</div>
			{#if note.due}
				<div>
					<dt>Date</dt>
					<dd>{note.due.replace('T', ' ')}</dd>
				</div>
			{/if}
			{#if note.until}
				<div>
					<dt>Ends</dt>
					<dd>{note.until.replace('T', ' ')}</dd>
				</div>
			{/if}
		</dl>

		<p class="details-hint">
			Open this item any time at <code>/default/{note.id}</code>.
		</p>
	</div>
{/if}

<style>
	.details-scrim {
		position: fixed;
		z-index: 130;
		inset: 0;
		background: rgba(0, 0, 0, 0.55);
		backdrop-filter: blur(4px);
		animation: details-fade 150ms ease;
	}

	@keyframes details-fade {
		from {
			opacity: 0;
		}
	}

	.details-dialog {
		position: fixed;
		z-index: 131;
		inset: 0;
		width: min(400px, calc(100vw - 36px));
		height: fit-content;
		margin: auto;
		padding: 18px 20px 20px;
		border: 1px solid var(--line);
		border-radius: 16px;
		background: var(--bg);
		box-shadow: var(--shadow-dialog);
	}

	.details-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.details-kind {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		color: var(--text-muted);
		font-size: 11px;
		letter-spacing: 0.02em;
	}

	.details-close {
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		margin-right: -4px;
		padding: 0;
		border: none;
		border-radius: 6px;
		background: transparent;
		color: var(--text-muted);
		cursor: pointer;
		transition:
			background-color 120ms ease,
			color 120ms ease;
	}

	.details-close:hover {
		background: var(--overlay-2);
		color: var(--text);
	}

	.details-close:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 1px;
	}

	.details-dialog h2 {
		margin-top: 10px;
		color: var(--text);
		font-size: 17px;
		font-weight: 600;
		line-height: 1.3;
	}

	.details-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 12px 18px;
		margin: 18px 0 0;
		padding-top: 16px;
		border-top: 1px solid var(--line);
	}

	.details-grid div {
		min-width: 0;
	}

	.details-grid dt {
		color: var(--text-faint);
		font-size: 10.5px;
		letter-spacing: 0.02em;
	}

	.details-grid dd {
		margin: 3px 0 0;
		overflow-wrap: anywhere;
		color: var(--text-soft);
		font-size: 12px;
	}

	.details-id {
		color: var(--text) !important;
		font-family: var(--editor-font);
		font-size: 18px !important;
		font-weight: 600;
		letter-spacing: -0.01em;
	}

	.details-hint {
		margin-top: 18px;
		padding-top: 14px;
		border-top: 1px solid var(--line);
		color: var(--text-faint);
		font-size: 11px;
		line-height: 1.55;
	}

	.details-hint code {
		padding: 1px 4px;
		border-radius: 4px;
		background: var(--overlay-2);
		color: var(--text-muted);
		font-family: var(--editor-font);
	}
</style>
