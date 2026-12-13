<script lang="ts">
	import Keyboard from '@lucide/svelte/icons/keyboard';
	import X from '@lucide/svelte/icons/x';
	import { prefersReducedMotion } from 'svelte/motion';
	import { fly } from 'svelte/transition';
	import { tooltip } from '../tooltip';
	import Keycap from './Keycap.svelte';

	type Props = {
		open: boolean;
		onClose: () => void;
	};

	let { open, onClose }: Props = $props();

	type Shortcut = {
		label: string;
		/** Each inner array is one chord; chords are pressed in order. */
		keys: string[][];
	};

	type Group = {
		title: string;
		items: Shortcut[];
	};

	const groups: Group[] = [
		{
			title: 'Search',
			items: [
				{ label: 'Search the vault', keys: [['ctrl', 'space']] },
				{ label: 'Search the vault', keys: [['ctrl', 'k']] },
				{ label: 'Complete a tag', keys: [['tab']] },
				{ label: 'Open the first result', keys: [['enter']] }
			]
		},
		{
			title: 'Tags',
			items: [
				{ label: 'Edit the open item’s tags', keys: [['ctrl', 'g']] },
				{ label: 'Focus the tags', keys: [['ctrl', 'd']] }
			]
		},
		{
			title: 'New',
			items: [
				{ label: 'Open the new menu', keys: [['ctrl', 'alt', 'n']] },
				{ label: 'New note', keys: [['ctrl', 'alt', 'n'], ['1']] },
				{ label: 'New task', keys: [['ctrl', 'alt', 'n'], ['2']] },
				{ label: 'New event', keys: [['ctrl', 'alt', 'n'], ['3']] }
			]
		},
		{
			title: 'Editor',
			items: [{ label: 'Find in the open item', keys: [['ctrl', 'shift', 'k']] }]
		},
		{
			title: 'General',
			items: [
				{ label: 'Keyboard shortcuts', keys: [['ctrl', '/']] },
				{ label: 'Close a menu or the open item', keys: [['esc']] }
			]
		}
	];

	function handleKeydown(event: KeyboardEvent) {
		if (!open || event.key !== 'Escape') return;

		event.preventDefault();
		event.stopPropagation();
		onClose();
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
	<div class="shortcuts-scrim" role="presentation" onclick={onClose}></div>
	<div
		class="shortcuts-dialog"
		role="dialog"
		aria-modal="true"
		aria-labelledby="shortcuts-title"
		transition:fly={{
			y: prefersReducedMotion.current ? 0 : 8,
			duration: prefersReducedMotion.current ? 0 : 180
		}}
	>
		<header class="shortcuts-bar">
			<span class="shortcuts-mark">
				<Keyboard size={16} strokeWidth={1.75} aria-hidden="true" />
			</span>
			<h2 id="shortcuts-title">Keyboard shortcuts</h2>
			<button
				type="button"
				class="shortcuts-close"
				aria-label="Close keyboard shortcuts"
				use:tooltip={'Close keyboard shortcuts'}
				onclick={onClose}
			>
				<X size={15} strokeWidth={2} aria-hidden="true" />
			</button>
		</header>

		<div class="shortcuts-body">
			{#each groups as group (group.title)}
				<section class="shortcuts-group" aria-label={group.title}>
					<h3>{group.title}</h3>
					<ul>
						{#each group.items as item (item.label + item.keys.flat().join('-'))}
							<li class="shortcut-row">
								<span class="shortcut-label">{item.label}</span>
								<span class="shortcut-keys">
									{#each item.keys as chord, index (index)}
										{#if index > 0}
											<span class="shortcut-then">then</span>
										{/if}
										<span class="shortcut-chord">
											{#each chord as key (key)}
												<Keycap value={key} />
											{/each}
										</span>
									{/each}
								</span>
							</li>
						{/each}
					</ul>
				</section>
			{/each}

			<section class="shortcuts-group" aria-label="Key icons">
				<h3>Key icons</h3>
				<ul class="shortcut-legend">
					<li><Keycap value="ctrl" /><span>Control</span></li>
					<li><Keycap value="shift" /><span>Shift</span></li>
					<li><Keycap value="command" /><span>Command</span></li>
					<li><Keycap value="option" /><span>Option / Alt</span></li>
				</ul>
			</section>
		</div>

		<footer class="shortcuts-foot">
			<Keycap value="esc" />
			<span>closes this sheet</span>
		</footer>
	</div>
{/if}

<style>
	.shortcuts-scrim {
		position: fixed;
		z-index: 140;
		inset: 0;
		background: rgba(0, 0, 0, 0.55);
		backdrop-filter: blur(4px);
		animation: shortcuts-fade 160ms ease;
	}

	@keyframes shortcuts-fade {
		from {
			opacity: 0;
		}
	}

	.shortcuts-dialog {
		position: fixed;
		z-index: 141;
		inset: 0;
		display: flex;
		flex-direction: column;
		width: min(460px, calc(100vw - 32px));
		height: fit-content;
		max-height: calc(100dvh - 32px);
		margin: auto;
		border: 1px solid var(--line);
		border-radius: 18px;
		background: var(--bg);
		box-shadow: var(--shadow-dialog);
		overflow: hidden;
	}

	.shortcuts-bar {
		display: flex;
		flex: none;
		align-items: center;
		gap: 10px;
		height: 56px;
		padding: 0 16px;
		border-bottom: 1px solid var(--line);
	}

	.shortcuts-mark {
		display: grid;
		flex: none;
		place-items: center;
		width: 30px;
		height: 30px;
		border: 1px solid var(--line);
		border-radius: 8px;
		color: var(--text-muted);
	}

	.shortcuts-bar h2 {
		flex: 1;
		color: var(--text);
		font-size: 14px;
		font-weight: 600;
	}

	.shortcuts-close {
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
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

	.shortcuts-close:hover {
		background: var(--overlay-2);
		color: var(--text);
	}

	.shortcuts-close:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 1px;
	}

	.shortcuts-body {
		overflow-y: auto;
		padding: 4px 16px 8px;
	}

	.shortcuts-group {
		padding: 12px 0 4px;
	}

	.shortcuts-group + .shortcuts-group {
		border-top: 1px solid var(--line);
	}

	.shortcuts-group h3 {
		padding: 0 2px 6px;
		color: var(--text-faint);
		font-size: 10.5px;
		font-weight: 600;
		letter-spacing: 0.05em;
		text-transform: uppercase;
	}

	.shortcuts-group ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.shortcut-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 14px;
		min-height: 34px;
		padding: 2px;
		border-radius: 6px;
	}

	.shortcut-label {
		color: var(--text-soft);
		font-size: 12.5px;
	}

	.shortcut-keys {
		display: flex;
		flex: none;
		align-items: center;
		gap: 5px;
	}

	.shortcut-chord {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}

	.shortcut-then {
		color: var(--text-faint);
		font-size: 10.5px;
		font-style: italic;
	}

	.shortcut-legend {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 18px;
		padding: 2px 2px 6px;
	}

	.shortcut-legend li {
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--text-muted);
		font-size: 11.5px;
	}

	.shortcuts-foot {
		display: flex;
		flex: none;
		align-items: center;
		gap: 8px;
		min-height: 46px;
		padding: 8px 16px;
		border-top: 1px solid var(--line);
		color: var(--text-faint);
		font-size: 11.5px;
	}

	@media (max-width: 460px) {
		.shortcut-row {
			gap: 8px;
		}

		.shortcut-label {
			font-size: 12px;
		}
	}
</style>
