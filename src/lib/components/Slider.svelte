<script lang="ts">
	import type { Snippet } from 'svelte';
	import { tooltip } from '../tooltip';

	type Props = {
		value: number;
		onchange: (value: number) => void;
		label: string;
		min?: number;
		max?: number;
		step?: number;
		/** Marked with a dot inside the track. */
		defaultValue?: number;
		/** Appended to the shown value, such as `%`. */
		suffix?: string;
		/** Click the value to type an exact number. */
		editable?: boolean;
		icon?: Snippet;
	};

	let {
		value,
		onchange,
		label,
		min = 0,
		max = 100,
		step = 1,
		defaultValue,
		suffix = '',
		editable = true,
		icon
	}: Props = $props();

	let editing = $state(false);
	let draft = $state('');
	let field = $state<HTMLInputElement | undefined>();

	const decimals = $derived(Number.isInteger(step) ? 0 : (String(step).split('.')[1] ?? '').length);
	const current = $derived(Number(value.toFixed(decimals)));
	const dot = $derived(
		min === max || defaultValue === undefined
			? null
			: Math.min(1, Math.max(0, (defaultValue - min) / (max - min)))
	);

	function settle(next: number): number {
		const clamped = Math.min(max, Math.max(min, next));
		return Number(clamped.toFixed(decimals));
	}

	function commit(): void {
		const parsed = Number((draft.split(suffix).join('') ?? '').trim());
		editing = false;
		if (!Number.isFinite(parsed)) return;
		onchange(settle(parsed));
	}

	$effect(() => {
		if (editing) field?.select();
	});
</script>

<div class="slider" role="group" aria-label={label} style="--dot: {dot ?? 0}">
	<div class="slider-head">
		<span class="slider-label">
			{#if icon}{@render icon()}{/if}
			<span>{label}</span>
		</span>

		{#if editing}
			<input
				bind:this={field}
				class="slider-field"
				type="text"
				inputmode="decimal"
				autocomplete="off"
				bind:value={draft}
				aria-label={label}
				onblur={commit}
				onkeydown={(event) => {
					if (event.key === 'Enter') {
						event.preventDefault();
						commit();
					} else if (event.key === 'Escape') {
						event.preventDefault();
						editing = false;
					}
				}}
			/>
		{:else if editable}
			<button
				type="button"
				class="slider-value is-editable"
				use:tooltip={'Type a value'}
				onclick={() => {
					draft = String(current);
					editing = true;
				}}
			>
				{current}{suffix}
			</button>
		{:else}
			<span class="slider-value">{current}{suffix}</span>
		{/if}
	</div>

	<div class="slider-track">
		<input
			class="slider-input"
			type="range"
			{min}
			{max}
			{step}
			value={current}
			aria-label={label}
			oninput={(event) => onchange(settle(Number(event.currentTarget.value)))}
		/>
		{#if dot !== null && dot > 0 && dot < 1}
			<span class="slider-default" aria-hidden="true"></span>
		{/if}
	</div>
</div>

<style>
	.slider {
		padding: 7px 10px 5px;
	}

	.slider-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		color: var(--text-soft);
		font-size: 12px;
	}

	.slider-label {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}

	.slider-value,
	.slider-field {
		flex: none;
		color: var(--text-faint);
		font-size: 10.5px;
		font-variant-numeric: tabular-nums;
		text-align: right;
	}

	.slider-value.is-editable {
		padding: 1px 4px;
		border: 1px solid transparent;
		border-radius: 4px;
		background: transparent;
		cursor: text;
		transition:
			color 120ms ease,
			border-color 120ms ease,
			background-color 120ms ease;
	}

	.slider-value.is-editable:hover,
	.slider-value.is-editable:focus-visible {
		border-color: var(--line);
		background: var(--overlay-2);
		color: var(--text-soft);
	}

	.slider-field {
		width: 44px;
		padding: 1px 4px;
		border: 1px solid var(--line-strong);
		border-radius: 4px;
		outline: none;
		background: var(--overlay-2);
	}

	.slider-track {
		position: relative;
		display: flex;
		align-items: center;
		height: 20px;
		margin-top: 3px;
	}

	.slider-input {
		appearance: none;
		width: 100%;
		height: 20px;
		margin: 0;
		background: transparent;
		cursor: pointer;
	}

	.slider-input:focus-visible {
		outline: none;
	}

	.slider-input::-webkit-slider-runnable-track {
		height: 3px;
		border-radius: 999px;
		background: var(--line-strong);
	}

	.slider-input::-webkit-slider-thumb {
		appearance: none;
		width: 11px;
		height: 11px;
		margin-top: -4px;
		border: none;
		border-radius: 50%;
		background: var(--text);
	}

	.slider-input::-moz-range-track {
		height: 3px;
		border-radius: 999px;
		background: var(--line-strong);
	}

	.slider-input::-moz-range-thumb {
		width: 11px;
		height: 11px;
		border: none;
		border-radius: 50%;
		background: var(--text);
	}

	/* Marks the default value on the track, inset by the thumb radius. */
	.slider-default {
		position: absolute;
		top: 50%;
		left: calc(5.5px + (100% - 11px) * var(--dot));
		width: 4px;
		height: 4px;
		border-radius: 50%;
		background: var(--text-faint);
		transform: translate(-50%, -50%);
		pointer-events: none;
	}
</style>
