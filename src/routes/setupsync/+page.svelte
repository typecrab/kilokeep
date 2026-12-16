<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Hash from '@lucide/svelte/icons/hash';
	import Loader from '@lucide/svelte/icons/loader';
	import MonitorSmartphone from '@lucide/svelte/icons/monitor-smartphone';
	import Plug from '@lucide/svelte/icons/plug';
	import Shield from '@lucide/svelte/icons/shield';
	import Smartphone from '@lucide/svelte/icons/smartphone';
	import X from '@lucide/svelte/icons/x';
	import { SvelteMap } from 'svelte/reactivity';
	import { fly } from 'svelte/transition';
	import { db, VAULT_ID, openDatabase } from '#lib/db';
	import { nextNoteId, seedNotes } from '#lib/notes';
	import { SyncEngine, type SyncDevice, type SyncStatus } from '#lib/sync/engine';
	import { formatSyncCode, isValidSyncCode, randomId } from '#lib/sync/code';
	import { mergeVaults, type MergeResult } from '#lib/sync/merge';
	import { normalizeSignaling, resolveSignaling } from '#lib/sync/signaling';
	import { writeSyncSettings } from '#lib/sync/settings';
	import { deserializeVault, serializeVault } from '#lib/vault';
	import type { VaultData } from '#lib/types';

	let code = $state('');
	let relay = $state('');
	let linkRelay = $state('');
	let automaticRelay = $state(false);
	let relayReady = $state(false);
	let deviceName = $state('');
	let devices = $state<SyncDevice[]>([]);
	let status = $state<SyncStatus>('connecting');
	let error = $state('');
	let loading = $state(true);
	let merging = $state(false);
	let mergeNote = $state('');
	let merged = $state<MergeResult | null>(null);
	let localVault = $state<VaultData | null>(null);
	let deviceId = $state('');
	let engine: SyncEngine | null = null;
	let remote = new SvelteMap<string, VaultData>();
	let remoteRevision = 0;
	let waiters: (() => void)[] = [];

	const otherDevices = $derived(devices.filter((device) => !device.self));
	const statusLabel = $derived(
		status === 'live'
			? 'Server connected'
			: status === 'connecting'
				? 'Finding a server…'
				: status === 'error'
					? 'Server not answering'
					: 'Not connected'
	);

	function notify() {
		const pending = waiters;
		waiters = [];
		for (const resolve of pending) resolve();
	}

	function wait(ms: number): Promise<void> {
		return new Promise((resolve) => {
			const timer = setTimeout(resolve, ms);
			waiters.push(() => {
				clearTimeout(timer);
				resolve();
			});
		});
	}

	async function loadLocalVault(): Promise<VaultData> {
		try {
			await openDatabase();
			const stored = await db.vaults.get(VAULT_ID);
			if (stored?.data) return deserializeVault(stored.data);
		} catch {
			// Fall back to the seed below.
		}

		const notes = seedNotes();
		return { notes, nextId: nextNoteId(notes) };
	}

	onMount(() => {
		let disposed = false;
		deviceId = `device-${randomId(24)}`;

		void (async () => {
			const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
			const rawCode = params.get('code') ?? '';
			const rawRelay = params.get('relay') ?? '';

			if (!isValidSyncCode(rawCode)) {
				error = 'This setup link is missing a valid vault code.';
				loading = false;
				return;
			}

			code = formatSyncCode(rawCode);
			linkRelay = rawRelay;
			automaticRelay = !normalizeSignaling(rawRelay);
			localVault = await loadLocalVault();

			const connected = await connectRelay();
			if (disposed) return;
			loading = false;

			if (!connected) {
				engine?.destroy();
				engine = null;
			}
		})();

		return () => {
			disposed = true;
			engine?.destroy();
			engine = null;
		};
	});

	/**
	 * Tests the signalling server from the link (or finds a public one) before
	 * the page offers to merge. A server that never answers is never saved or used.
	 */
	async function connectRelay(): Promise<boolean> {
		engine?.destroy();
		engine = null;
		error = '';
		relayReady = false;

		const configured = normalizeSignaling(linkRelay);
		let resolved: string;
		try {
			resolved = await resolveSignaling(configured ? linkRelay : '');
		} catch (cause) {
			error =
				cause instanceof Error
					? cause.message
					: 'No signalling server answered. Ask the other device for a new link.';
			return false;
		}

		relay = resolved;
		relayReady = true;

		engine = new SyncEngine({
			code,
			relay,
			deviceId,
			deviceName: 'This device',
			onRemote: (vault, device) => {
				remote.set(device.id, vault);
				remoteRevision += 1;
				notify();
			},
			onDevices: (list) => {
				devices = list;
			},
			onStatus: (next, message) => {
				status = next;
				if (message) error = message;
				else if (next === 'live') error = '';
			}
		});

		await engine.connect();
		return true;
	}

	function retryRelay(): void {
		if (merging) return;
		error = '';
		loading = true;
		void connectRelay().then((connected) => {
			loading = false;
			if (!connected) {
				engine?.destroy();
				engine = null;
			}
		});
	}

	async function finish() {
		if (!localVault || merging || !deviceName.trim() || !relayReady) return;

		merging = true;
		error = '';
		mergeNote = 'Publishing this vault…';

		try {
			if (!engine) throw new Error('The sync server is not ready yet.');

			engine.updateDeviceName(deviceName.trim());

			const before = remoteRevision;
			engine.publish(localVault);
			await engine.flush();

			mergeNote = 'Waiting for the other device…';
			while (remoteRevision === before) {
				await wait(3500);
				break;
			}

			mergeNote = 'Merging both vaults…';
			const result = mergeVaults(localVault, [...remote.values()]);
			merged = result;

			writeSyncSettings({
				enabled: true,
				deviceId,
				deviceName: deviceName.trim(),
				code,
				relay,
				automatic: automaticRelay,
				autosync: true
			});

			await db.vaults.put({
				id: VAULT_ID,
				data: serializeVault(result.vault)
			});

			// Publish the union so the device that created the link receives
			// every item too, even if it was offline during the first merge.
			engine.publish(result.vault);
			await engine.flush();

			await goto(resolve('/default/[[id]]', {}));
		} catch (cause) {
			error = cause instanceof Error ? cause.message : 'Could not finish the sync setup.';
			merging = false;
			mergeNote = '';
		}
	}
</script>

<svelte:head>
	<title>Enable sync · KiloKeep</title>
	<meta name="description" content="Attach this KiloKeep vault to another device with one code." />
</svelte:head>

<main class="setup-page">
	<header class="setup-brand">
		<span class="brand-mark">K</span>
		<span>KiloKeep</span>
	</header>

	<section class="setup-card" aria-live="polite">
		{#if loading}
			<div class="setup-loading">
				<span class="spin"><Loader size={20} strokeWidth={1.6} aria-hidden="true" /></span>
				<p>Opening this vault…</p>
			</div>
		{:else if error && !code}
			<div class="setup-error-state">
				<h1>This link is not usable.</h1>
				<p>{error}</p>
				<a class="text-link" href={resolve('/default/[[id]]', {})}>Open the vault</a>
			</div>
		{:else}
			<div class="setup-heading">
				<p class="eyebrow">Enable sync for vault</p>
				<div class="vault-line">
					<h1>Default</h1>
					<button
						type="button"
						class="vault-chevron"
						aria-label="Switch vault — coming soon"
						disabled
					>
						<ChevronDown size={17} strokeWidth={1.75} aria-hidden="true" />
					</button>
				</div>
				<p class="setup-copy">
					This device joins the same encrypted room as the device that made the link. Both vaults
					merge into one after you continue.
				</p>
			</div>

			<div class="setup-details">
				<div class="detail-block">
					<h2>Other device name(s):</h2>
					{#if otherDevices.length}
						<ul class="device-list">
							{#each otherDevices as device (device.id)}
								<li>
									<MonitorSmartphone size={15} strokeWidth={1.6} aria-hidden="true" />
									<span>{device.name}</span>
									<span class="device-state">ready</span>
								</li>
							{/each}
						</ul>
					{:else}
						<div class="device-empty">
							<Smartphone size={15} strokeWidth={1.6} aria-hidden="true" />
							<span>Waiting for the other device…</span>
						</div>
					{/if}
				</div>

				<div class="detail-block">
					<h2>Vault code</h2>
					<div class="code-row">
						<Hash size={14} strokeWidth={1.7} aria-hidden="true" />
						<code>{code}</code>
					</div>
				</div>

				<div class="detail-block">
					<h2>Signalling server</h2>
					<div class="relay-row">
						<Plug size={14} strokeWidth={1.7} aria-hidden="true" />
						<code>{relay || 'Finding one…'}</code>
						<span
							class="status-pill"
							class:is-live={status === 'live'}
							class:is-error={status === 'error'}
						>
							{statusLabel}
						</span>
					</div>
				</div>
			</div>

			{#if error}
				<div class="setup-inline-error" role="alert">
					<span>{error}</span>
					{#if !relayReady && !loading && code}
						<button type="button" class="retry-button" onclick={retryRelay}>Try again</button>
					{/if}
				</div>
			{/if}

			<form class="name-row" onsubmit={finish}>
				<label class="name-field">
					<span>Set a display name</span>
					<input
						bind:value={deviceName}
						type="text"
						placeholder="Ivaan’s phone"
						autocomplete="off"
						disabled={merging || !relayReady}
					/>
				</label>

				{#if deviceName.trim()}
					<button
						type="submit"
						class="next-button"
						aria-label="Merge vaults and continue"
						title={relayReady ? 'Merge both vaults' : 'Waiting for a server'}
						disabled={merging || !relayReady}
						transition:fly={{ y: 4, duration: 140 }}
					>
						{#if merging}
							<span class="spin"><Loader size={18} strokeWidth={1.8} aria-hidden="true" /></span>
						{:else}
							<ArrowRight size={18} strokeWidth={1.9} aria-hidden="true" />
						{/if}
					</button>
				{/if}
			</form>

			{#if mergeNote}
				<p class="merge-note">{mergeNote}</p>
			{/if}

			{#if merged}
				<p class="merge-note">
					{merged.added} added · {merged.updated} updated · {merged.removed} duplicate{merged.removed ===
					1
						? ''
						: 's'} removed
				</p>
			{/if}

			<div class="setup-foot">
				<p>
					<Shield size={13} strokeWidth={1.7} aria-hidden="true" />
					Everything is encrypted with the vault code before it leaves this device.
				</p>
				<a class="text-link" href={resolve('/default/[[id]]', {})}>
					<X size={12} strokeWidth={2} aria-hidden="true" />
					Cancel
				</a>
			</div>
		{/if}
	</section>
</main>

<style>
	.setup-page {
		display: flex;
		flex-direction: column;
		align-items: center;
		min-height: 100dvh;
		padding: clamp(28px, 6vh, 64px) 20px 40px;
		gap: clamp(28px, 5vh, 52px);
	}

	.setup-brand {
		display: flex;
		align-items: center;
		gap: 9px;
		color: var(--text-soft);
		font-size: 12px;
		font-weight: 600;
		letter-spacing: -0.01em;
	}

	.brand-mark {
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		border: 1px solid var(--line-strong);
		border-radius: 7px;
		color: var(--text);
		font-size: 11px;
		font-weight: 700;
	}

	.setup-card {
		width: min(540px, 100%);
		padding: clamp(22px, 3vw, 32px);
		border: 1px solid var(--line);
		border-radius: 18px;
		background: var(--panel);
		box-shadow: var(--shadow-dialog);
	}

	.setup-loading {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 10px;
		min-height: 180px;
		color: var(--text-muted);
		font-size: 12.5px;
	}

	.setup-error-state {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 12px 4px;
	}

	.setup-error-state h1 {
		font-size: 20px;
		font-weight: 600;
		letter-spacing: -0.02em;
	}

	.setup-error-state p {
		color: var(--text-muted);
		font-size: 12.5px;
		line-height: 1.6;
	}

	.eyebrow {
		color: var(--text-faint);
		font-size: 11px;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}

	.vault-line {
		display: flex;
		align-items: center;
		gap: 4px;
		margin-top: 3px;
	}

	.vault-line h1 {
		font-size: 30px;
		font-weight: 650;
		letter-spacing: -0.035em;
		line-height: 1.1;
	}

	.vault-chevron {
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		padding: 0;
		border: none;
		border-radius: 6px;
		background: transparent;
		color: var(--text-faint);
		cursor: default;
	}

	.setup-copy {
		margin-top: 9px;
		color: var(--text-muted);
		font-size: 12px;
		line-height: 1.6;
	}

	.setup-details {
		display: flex;
		flex-direction: column;
		gap: 16px;
		margin-top: 22px;
		padding-top: 20px;
		border-top: 1px solid var(--line);
	}

	.detail-block {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.detail-block h2 {
		color: var(--text-faint);
		font-size: 10.5px;
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}

	.device-list {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.device-list li {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 8px 10px;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: var(--overlay-1);
		color: var(--text-soft);
		font-size: 12px;
	}

	.device-state {
		margin-left: auto;
		color: #7cc394;
		font-size: 10.5px;
	}

	.device-empty {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 9px 10px;
		border: 1px dashed var(--line-strong);
		border-radius: 8px;
		color: var(--text-faint);
		font-size: 11.5px;
	}

	.code-row,
	.relay-row {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		padding: 9px 10px;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: var(--overlay-1);
		color: var(--text-faint);
	}

	.code-row code,
	.relay-row code {
		overflow: hidden;
		color: var(--text-soft);
		font-family: var(--editor-font);
		font-size: 11px;
		line-height: 1.5;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.code-row code {
		color: var(--text);
		letter-spacing: 0.04em;
		user-select: all;
	}

	.status-pill {
		flex: none;
		margin-left: auto;
		color: var(--text-faint);
		font-size: 10px;
		white-space: nowrap;
	}

	.status-pill.is-live {
		color: #7cc394;
	}

	.status-pill.is-error {
		color: #ff8f87;
	}

	.setup-inline-error {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-top: 14px;
		color: #ff8f87;
		font-size: 11.5px;
		line-height: 1.5;
	}

	.retry-button {
		flex: none;
		padding: 3px 8px;
		border: 1px solid var(--line-strong);
		border-radius: 6px;
		background: transparent;
		color: var(--text-soft);
		font-size: 10.5px;
		cursor: pointer;
	}

	.retry-button:hover {
		background: var(--overlay-2);
		color: var(--text);
	}

	.name-row {
		display: flex;
		align-items: flex-end;
		gap: 8px;
		margin-top: 22px;
	}

	.name-field {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
	}

	.name-field > span {
		color: var(--text-muted);
		font-size: 11.5px;
	}

	.name-field input {
		height: 38px;
		padding: 0 11px;
		border: 1px solid var(--line);
		border-radius: 9px;
		outline: none;
		background: var(--overlay-1);
		color: var(--text);
		font-size: 12.5px;
		transition:
			border-color 140ms ease,
			background-color 140ms ease;
	}

	.name-field input:hover {
		border-color: var(--line-strong);
	}

	.name-field input:focus {
		border-color: var(--text-muted);
		background: var(--overlay-2);
	}

	.name-field input::placeholder {
		color: var(--text-faint);
	}

	.next-button {
		display: grid;
		flex: none;
		place-items: center;
		width: 38px;
		height: 38px;
		padding: 0;
		border: 1px solid var(--text);
		border-radius: 9px;
		background: var(--text);
		color: var(--bg);
		cursor: pointer;
		transition:
			opacity 140ms ease,
			transform 140ms ease;
	}

	.next-button:hover {
		opacity: 0.88;
	}

	.next-button:active {
		transform: scale(0.96);
	}

	.next-button:disabled {
		opacity: 0.5;
		cursor: default;
	}

	.merge-note {
		margin-top: 10px;
		color: var(--text-faint);
		font-size: 11px;
		line-height: 1.5;
	}

	.setup-foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 14px;
		margin-top: 24px;
		padding-top: 16px;
		border-top: 1px solid var(--line);
	}

	.setup-foot p {
		display: flex;
		align-items: flex-start;
		gap: 6px;
		color: var(--text-faint);
		font-size: 10.5px;
		line-height: 1.5;
	}

	.text-link {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 4px;
		color: var(--text-muted);
		font-size: 11px;
		text-decoration: none;
	}

	.text-link:hover {
		color: var(--text);
	}

	.spin {
		display: inline-flex;
		animation: spin 900ms linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	@media (max-width: 520px) {
		.setup-page {
			padding: 20px 12px 28px;
			gap: 22px;
		}

		.setup-card {
			padding: 20px 16px;
		}

		.setup-foot {
			flex-direction: column;
			align-items: flex-start;
		}
	}
</style>
