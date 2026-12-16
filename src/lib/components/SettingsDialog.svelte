<script lang="ts">
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import CloudCheck from '@lucide/svelte/icons/cloud-check';
	import Copy from '@lucide/svelte/icons/copy';
	import Download from '@lucide/svelte/icons/download';
	import HardDrive from '@lucide/svelte/icons/hard-drive';
	import Monitor from '@lucide/svelte/icons/monitor';
	import Moon from '@lucide/svelte/icons/moon';
	import Palette from '@lucide/svelte/icons/palette';
	import QrCode from '@lucide/svelte/icons/qr-code';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Search from '@lucide/svelte/icons/search';
	import Sun from '@lucide/svelte/icons/sun';
	import Upload from '@lucide/svelte/icons/upload';
	import X from '@lucide/svelte/icons/x';
	import QRCode from 'qrcode';
	import { untrack } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { fly } from 'svelte/transition';
	import {
		EDITOR_FONTS,
		INTERFACE_FONTS,
		preferences,
		setEditorFont,
		setInterfaceFont,
		setThemeMode,
		setWeekStart
	} from '../preferences.svelte';
	import type { EditorFontId, InterfaceFontId } from '../preferences.svelte';
	import {
		disableSync,
		enableSync,
		setAutosync,
		syncLink,
		syncState,
		updateDeviceName
	} from '../sync-store.svelte';
	import type { SettingsSection } from '../settings-sections';
	import { tooltip } from '../tooltip';

	type Props = {
		open: boolean;
		initialSection?: SettingsSection;
		onClose: () => void;
		onSectionChange?: (section: SettingsSection) => void;
		onExport: () => string | null | Promise<string | null>;
		onImport: (file: File) => Promise<string | null>;
	};

	let { open, initialSection, onClose, onSectionChange, onExport, onImport }: Props = $props();

	const sections: {
		id: SettingsSection;
		label: string;
		description: string;
		keywords: string;
		icon: typeof Palette;
	}[] = [
		{
			id: 'appearance',
			label: 'Appearance',
			description: 'Theme and typography for the interface and the editor.',
			keywords: 'theme light dark system font typeface interface editor geist mono sans',
			icon: Palette
		},
		{
			id: 'general',
			label: 'General',
			description: 'Calendar defaults and how dates are grouped.',
			keywords: 'week start sunday monday calendar dates',
			icon: CalendarDays
		},
		{
			id: 'vault',
			label: 'Vault',
			description: 'Backup files that can move between devices.',
			keywords: 'vault import export backup file kilokeepvault',
			icon: HardDrive
		},
		{
			id: 'sync',
			label: 'Sync',
			description: 'Connect vaults with an encrypted room code.',
			keywords: 'sync device relay signalling webrtc yjs code qr encryption key',
			icon: RefreshCw
		}
	];

	let section = $state<SettingsSection>('appearance');
	let search = $state('');

	let exportError = $state('');
	let exportNotice = $state('');
	let exporting = $state(false);

	let importFile = $state<File | null>(null);
	let importError = $state('');
	let importNotice = $state('');
	let importing = $state(false);

	let deviceNameDraft = $state('');
	let relayDraft = $state('');
	let syncError = $state('');
	let syncNotice = $state('');
	let enabling = $state(false);
	let savingName = $state(false);
	let copied = $state(false);
	let qrDataUrl = $state('');
	let linkValue = $state('');

	const syncDevices = $derived(syncState.devices.filter((device) => !device.self));
	const syncStatusLabel = $derived(
		syncState.status === 'live'
			? 'Connected'
			: syncState.status === 'connecting'
				? 'Connecting…'
				: syncState.status === 'error'
					? 'Server issue'
					: 'Off'
	);

	const filteredSections = $derived.by(() => {
		const needle = search.trim().toLowerCase();
		if (!needle) return sections;

		return sections.filter((entry) =>
			`${entry.label} ${entry.description} ${entry.keywords}`.toLowerCase().includes(needle)
		);
	});
	const currentSection = $derived(sections.find((entry) => entry.id === section) ?? sections[0]);

	$effect(() => {
		if (!open) return;

		section = untrack(() => initialSection) ?? 'appearance';
		search = '';
		exportError = '';
		exportNotice = '';
		exporting = false;
		importFile = null;
		importError = '';
		importNotice = '';
		importing = false;
		deviceNameDraft = untrack(() => syncState.deviceName);
		relayDraft = untrack(() => (syncState.automatic ? '' : syncState.relay));
		syncError = '';
		syncNotice = '';
		enabling = false;
		savingName = false;
		copied = false;
	});

	$effect(() => {
		if (!syncState.enabled || !syncState.code || !syncState.relay) {
			qrDataUrl = '';
			linkValue = '';
			return;
		}

		const link = syncLink(syncState.code, syncState.relay);
		linkValue = link;
		let cancelled = false;

		void QRCode.toDataURL(link, {
			width: 220,
			margin: 1,
			errorCorrectionLevel: 'M',
			color: { dark: '#0a0a0a', light: '#ffffff' }
		})
			.then((url) => {
				if (!cancelled) qrDataUrl = url;
			})
			.catch(() => {
				if (!cancelled) qrDataUrl = '';
			});

		return () => {
			cancelled = true;
		};
	});

	// Keep the URL hash in step with the page the user is looking at.
	$effect(() => {
		if (!open) return;
		onSectionChange?.(section);
	});

	// And follow the hash when it changes from outside the dialog.
	$effect(() => {
		if (open && initialSection && initialSection !== section) section = initialSection;
	});

	$effect(() => {
		const list = filteredSections;
		if (list.length > 0 && !list.some((entry) => entry.id === section)) {
			section = list[0].id;
		}
	});

	function close() {
		if (exporting || importing) return;
		onClose();
	}

	async function runEnableSync(event: SubmitEvent) {
		event.preventDefault();
		syncError = '';
		syncNotice = '';

		enabling = true;
		try {
			const result = await enableSync({
				deviceName: deviceNameDraft,
				relay: relayDraft
			});
			deviceNameDraft = syncState.deviceName;
			relayDraft = syncState.automatic ? '' : result.relay;
			syncNotice = 'Sync enabled. Share the code or QR with another device.';
		} catch (error) {
			syncError = error instanceof Error ? error.message : 'Could not enable sync.';
		} finally {
			enabling = false;
		}
	}

	function saveName(event: SubmitEvent) {
		event.preventDefault();
		syncError = '';
		syncNotice = '';
		savingName = true;

		try {
			updateDeviceName(deviceNameDraft);
			syncNotice = 'Device name saved.';
		} catch {
			syncError = 'Could not save the device name.';
		} finally {
			savingName = false;
		}
	}

	async function copyText(value: string, flag: 'code' | 'link') {
		try {
			await navigator.clipboard.writeText(value);
			copied = true;
			syncNotice = flag === 'code' ? 'Code copied.' : 'Sync link copied.';
			setTimeout(() => {
				copied = false;
			}, 1600);
		} catch {
			syncError = 'The clipboard is not available in this browser.';
		}
	}

	function turnOffSync() {
		disableSync();
		relayDraft = '';
		syncNotice = 'Sync disabled on this device. The code still exists on your other devices.';
	}

	async function runExport(event: SubmitEvent) {
		event.preventDefault();
		exportError = '';
		exportNotice = '';

		exporting = true;
		try {
			const result = await onExport();
			if (result) {
				exportError = result;
				return;
			}
			exportNotice = 'Vault exported.';
		} catch {
			exportError = 'Could not export the vault.';
		} finally {
			exporting = false;
		}
	}

	async function runImport(event: SubmitEvent) {
		event.preventDefault();
		importError = '';
		importNotice = '';

		if (!importFile) {
			importError = 'Choose a .kilokeepvault file first.';
			return;
		}

		importing = true;
		try {
			const result = await onImport(importFile);
			if (result) {
				importError = result;
				return;
			}
			importNotice = 'Vault imported.';
			importFile = null;
		} catch {
			importError = 'Could not import that vault.';
		} finally {
			importing = false;
		}
	}

	function handleKeydown(event: KeyboardEvent) {
		if (!open || event.key !== 'Escape' || exporting || importing) return;

		event.preventDefault();
		close();
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
	<div class="settings-scrim" role="presentation" onclick={close}></div>
	<div
		class="settings-dialog"
		role="dialog"
		aria-modal="true"
		aria-labelledby="settings-title"
		transition:fly={{
			y: prefersReducedMotion.current ? 0 : 8,
			duration: prefersReducedMotion.current ? 0 : 180
		}}
	>
		<aside class="settings-side">
			<div class="settings-side-top">
				<h2 id="settings-title">Settings</h2>
				<button
					type="button"
					class="settings-close"
					aria-label="Close settings"
					use:tooltip={'Close settings'}
					onclick={close}
				>
					<X size={15} strokeWidth={2} aria-hidden="true" />
				</button>
			</div>

			<label class="settings-search">
				<Search size={14} strokeWidth={1.75} aria-hidden="true" />
				<input
					bind:value={search}
					type="search"
					placeholder="Search settings"
					aria-label="Search settings"
					autocomplete="off"
					spellcheck="false"
				/>
			</label>

			<nav class="settings-nav" aria-label="Settings sections">
				{#each filteredSections as entry (entry.id)}
					{@const SectionIcon = entry.icon}
					<button
						type="button"
						class:is-on={section === entry.id}
						aria-current={section === entry.id ? 'page' : undefined}
						onclick={() => (section = entry.id)}
					>
						<SectionIcon size={15} strokeWidth={1.75} aria-hidden="true" />
						<span>{entry.label}</span>
					</button>
				{/each}

				{#if filteredSections.length === 0}
					<p class="settings-none">No settings found.</p>
				{/if}
			</nav>

			<p class="settings-version">KiloKeep · local vault</p>
		</aside>

		<section class="settings-main" aria-live="polite">
			<header class="settings-heading">
				<h2>{currentSection.label}</h2>
				<p>{currentSection.description}</p>
			</header>

			<div class="settings-content">
				{#if section === 'appearance'}
					<div class="settings-group">
						<div class="setting">
							<div class="setting-copy">
								<h3>Theme</h3>
								<p>Follow the system or pin a light or dark ramp.</p>
							</div>

							<div class="segmented" role="group" aria-label="Theme">
								<button
									type="button"
									class:is-on={preferences.themeMode === 'system'}
									aria-pressed={preferences.themeMode === 'system'}
									onclick={() => setThemeMode('system')}
								>
									<Monitor size={13} strokeWidth={1.75} aria-hidden="true" />
									<span>System</span>
								</button>
								<button
									type="button"
									class:is-on={preferences.themeMode === 'light'}
									aria-pressed={preferences.themeMode === 'light'}
									onclick={() => setThemeMode('light')}
								>
									<Sun size={13} strokeWidth={1.75} aria-hidden="true" />
									<span>Light</span>
								</button>
								<button
									type="button"
									class:is-on={preferences.themeMode === 'dark'}
									aria-pressed={preferences.themeMode === 'dark'}
									onclick={() => setThemeMode('dark')}
								>
									<Moon size={13} strokeWidth={1.75} aria-hidden="true" />
									<span>Dark</span>
								</button>
							</div>
						</div>

						<div class="setting">
							<div class="setting-copy">
								<h3>Interface font</h3>
								<p>Used across the list, menus, and settings.</p>
							</div>

							<div class="select-wrap">
								<select
									aria-label="Interface font"
									value={preferences.interfaceFont}
									onchange={(event) =>
										setInterfaceFont(event.currentTarget.value as InterfaceFontId)}
								>
									{#each INTERFACE_FONTS as font (font.id)}
										<option value={font.id}>{font.label}</option>
									{/each}
								</select>
								<span class="select-chevron" aria-hidden="true">
									<ChevronDown size={13} strokeWidth={2} />
								</span>
							</div>
						</div>

						<div class="setting">
							<div class="setting-copy">
								<h3>Editor font</h3>
								<p>The body text inside notes, tasks, and events.</p>
							</div>

							<div class="select-wrap">
								<select
									aria-label="Editor font"
									value={preferences.editorFont}
									onchange={(event) => setEditorFont(event.currentTarget.value as EditorFontId)}
								>
									{#each EDITOR_FONTS as font (font.id)}
										<option value={font.id}>{font.label}</option>
									{/each}
								</select>
								<span class="select-chevron" aria-hidden="true">
									<ChevronDown size={13} strokeWidth={2} />
								</span>
							</div>
						</div>
					</div>

					<div class="font-preview">
						<span class="font-preview-label">Preview</span>
						<p class="font-preview-screen">A quiet place for everything worth keeping.</p>
						<p class="font-preview-editor">
							The quick brown fox jumps over the lazy dog while the vault stays local.
						</p>
					</div>
				{:else if section === 'general'}
					<div class="settings-group">
						<div class="setting">
							<div class="setting-copy">
								<h3>Start of week</h3>
								<p>Calendar grids and week ranges begin on this day.</p>
							</div>

							<div class="segmented" role="group" aria-label="Start of week">
								<button
									type="button"
									class:is-on={preferences.weekStart === 0}
									aria-pressed={preferences.weekStart === 0}
									onclick={() => setWeekStart(0)}
								>
									<span>Sunday</span>
								</button>
								<button
									type="button"
									class:is-on={preferences.weekStart === 1}
									aria-pressed={preferences.weekStart === 1}
									onclick={() => setWeekStart(1)}
								>
									<span>Monday</span>
								</button>
							</div>
						</div>
					</div>

					<p class="settings-hint">
						The schedule card still looks ahead from today. Only the calendar’s weekly grid and
						week-range title change.
					</p>
				{:else if section === 'vault'}
					<div class="settings-group">
						<h3 class="group-title">
							<Download size={14} strokeWidth={1.75} aria-hidden="true" />
							Export
						</h3>
						<p class="group-copy">
							Save a <code>.kilokeepvault</code> backup file. It is readable JSON with every note, task,
							and event.
						</p>

						<form class="settings-form" onsubmit={runExport}>
							{#if exportError}
								<p class="settings-error" role="alert">{exportError}</p>
							{/if}
							{#if exportNotice}
								<p class="settings-success" role="status">{exportNotice}</p>
							{/if}

							<div class="form-actions">
								<button type="submit" class="button button-primary" disabled={exporting}>
									{#if exporting}
										Exporting…
									{:else}
										<Download size={13} strokeWidth={2.25} aria-hidden="true" />
										Export vault
									{/if}
								</button>
							</div>
						</form>
					</div>

					<div class="settings-group">
						<h3 class="group-title">
							<Upload size={14} strokeWidth={1.75} aria-hidden="true" />
							Import
						</h3>
						<p class="group-copy">
							Importing replaces every item in this vault. Export a copy first if you want to keep
							the current notes.
						</p>

						<form class="settings-form" onsubmit={runImport}>
							<label class="file-pick">
								<HardDrive size={15} strokeWidth={1.75} aria-hidden="true" />
								<span>{importFile ? importFile.name : 'Choose a .kilokeepvault file'}</span>
								<input
									type="file"
									accept=".kilokeepvault,application/json"
									aria-label="Choose a vault file"
									onchange={(event) => {
										importFile = event.currentTarget.files?.[0] ?? null;
										importError = '';
										importNotice = '';
									}}
								/>
							</label>

							{#if importError}
								<p class="settings-error" role="alert">{importError}</p>
							{/if}
							{#if importNotice}
								<p class="settings-success" role="status">{importNotice}</p>
							{/if}

							<div class="form-actions">
								<button
									type="submit"
									class="button button-primary"
									disabled={importing || !importFile}
								>
									{#if importing}
										Importing…
									{:else}
										<Upload size={13} strokeWidth={2.25} aria-hidden="true" />
										Import and replace
									{/if}
								</button>
							</div>
						</form>
					</div>
				{:else if section === 'sync'}
					{#if !syncState.enabled}
						<div class="settings-group">
							<h3 class="group-title">
								<RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
								Enable sync
							</h3>
							<p class="group-copy">
								A room code links this vault to another device. Peers connect through a public
								WebRTC signalling server, and everything they exchange is encrypted with that code.
							</p>

							<form class="settings-form" onsubmit={runEnableSync}>
								{#if syncError}
									<p class="settings-error" role="alert">{syncError}</p>
								{/if}
								{#if syncNotice}
									<p class="settings-success" role="status">{syncNotice}</p>
								{/if}

								<label class="field">
									<span>Device name</span>
									<input
										bind:value={deviceNameDraft}
										type="text"
										placeholder="Ivaan’s laptop"
										autocomplete="off"
										required
									/>
								</label>

								<label class="field">
									<span>
										Signalling server <em>optional — picks a public server when blank</em>
									</span>
									<input
										bind:value={relayDraft}
										type="text"
										placeholder="Automatic (public server)"
										autocomplete="off"
										spellcheck="false"
									/>
								</label>

								<div class="form-actions">
									<button
										type="submit"
										class="button button-primary"
										disabled={enabling || !deviceNameDraft.trim()}
									>
										{#if enabling}
											<span class="is-spinning">
												<RefreshCw size={13} strokeWidth={2.25} aria-hidden="true" />
											</span>
											Checking server…
										{:else}
											<RefreshCw size={13} strokeWidth={2.25} aria-hidden="true" />
											Enable sync
										{/if}
									</button>
								</div>
							</form>
						</div>

						<p class="settings-hint">
							The code is random and only lives in this browser. Keep a copy: anyone with the code
							can read the synced vault. The signalling server only helps peers find each other.
						</p>
					{:else}
						<div class="settings-group">
							<h3 class="group-title">
								<CloudCheck size={14} strokeWidth={1.75} aria-hidden="true" />
								Sync is on
							</h3>
							<p class="group-copy">
								This vault is attached to a room code. Every device that uses the same code
								converges on one merged vault. With Autosync on, each change, delete, or restore
								syncs as it happens.
							</p>

							{#if syncError}
								<p class="settings-error" role="alert">{syncError}</p>
							{/if}
							{#if syncNotice}
								<p class="settings-success" role="status">{syncNotice}</p>
							{/if}

							<form class="settings-form name-form" onsubmit={saveName}>
								<label class="field">
									<span>Device name</span>
									<div class="inline-field">
										<input bind:value={deviceNameDraft} type="text" autocomplete="off" required />
										<button
											type="submit"
											class="button button-subtle"
											disabled={savingName ||
												!deviceNameDraft.trim() ||
												deviceNameDraft.trim() === syncState.deviceName}
										>
											Save
										</button>
									</div>
								</label>
							</form>

							<div class="setting">
								<div class="setting-copy">
									<h3>Autosync</h3>
									<p>
										Publish changes as you make them. When this is off, use Sync now in the sync
										menu to publish and pull.
									</p>
								</div>

								<button
									type="button"
									class="switch"
									class:is-on={syncState.autosync}
									role="switch"
									aria-checked={syncState.autosync}
									aria-label="Autosync"
									onclick={() => setAutosync(!syncState.autosync)}
								>
									<span></span>
								</button>
							</div>

							<div class="sync-card">
								<div class="sync-card-head">
									<span>Vault code</span>
									<button
										type="button"
										class="copy-button"
										onclick={() => void copyText(syncState.code, 'code')}
									>
										<Copy size={12} strokeWidth={1.85} aria-hidden="true" />
										{copied ? 'Copied' : 'Copy'}
									</button>
								</div>

								<code class="sync-code">{syncState.code}</code>

								<div class="sync-status-line">
									<span
										class="sync-pill"
										class:is-live={syncState.status === 'live'}
										class:is-error={syncState.status === 'error'}
									>
										<span class="sync-dot"></span>
										{syncStatusLabel}
									</span>
									<span class="relay-kind">
										{syncState.automatic ? 'Public signalling server' : 'Custom signalling server'}
									</span>
								</div>

								<p class="sync-relay-url" title={syncState.relay}>{syncState.relay}</p>

								<div class="sync-qr">
									{#if qrDataUrl}
										<img
											src={qrDataUrl}
											alt="QR code that opens this vault on another device"
											width="180"
											height="180"
										/>
									{:else}
										<div class="sync-qr-empty">
											<QrCode size={28} strokeWidth={1.4} aria-hidden="true" />
										</div>
									{/if}
								</div>

								<p class="sync-qr-copy">
									Scan this on the other device, or open the link. It carries the code and server.
								</p>

								<button
									type="button"
									class="copy-link"
									title={linkValue}
									onclick={() => void copyText(linkValue, 'link')}
								>
									Copy setup link
								</button>
							</div>

							<div class="setting sync-devices-setting">
								<div class="setting-copy">
									<h3>Other devices</h3>
									{#if syncDevices.length}
										<ul class="device-list">
											{#each syncDevices as device (device.id)}
												<li>
													<span class="sync-dot" class:is-live={device.online} aria-hidden="true"
													></span>
													<span class="device-name">{device.name}</span>
													<span class="device-state">
														{device.online ? 'Online' : 'Offline'} ·
														{device.version === 'latest' ? 'Latest' : 'Older'}
													</span>
												</li>
											{/each}
										</ul>
									{:else}
										<p class="group-copy">
											No other device has joined this code yet. Open this code on another device
											while this one stays open.
										</p>
									{/if}
								</div>
								<span class="device-count">
									{syncDevices.length}
									{syncDevices.length === 1 ? 'device' : 'devices'}
								</span>
							</div>

							<div class="form-actions">
								<button type="button" class="button button-quiet" onclick={turnOffSync}>
									Disable sync
								</button>
							</div>
						</div>

						<p class="settings-hint">
							Notes, tasks, events, tags, progress, and dates are all encrypted with the code before
							they leave this device.
						</p>
					{/if}
				{/if}
			</div>
		</section>
	</div>
{/if}

<style>
	.settings-scrim {
		position: fixed;
		z-index: 120;
		inset: 0;
		background: rgba(0, 0, 0, 0.55);
		backdrop-filter: blur(4px);
		animation: fade-in 180ms ease;
	}

	@keyframes fade-in {
		from {
			opacity: 0;
		}
	}

	.settings-dialog {
		position: fixed;
		z-index: 121;
		inset: 0;
		display: flex;
		width: min(880px, calc(100vw - 32px));
		height: min(620px, calc(100dvh - 32px));
		margin: auto;
		overflow: hidden;
		border: 1px solid var(--line);
		border-radius: 18px;
		background: var(--bg);
		box-shadow: var(--shadow-dialog);
	}

	.settings-side {
		display: flex;
		flex: none;
		flex-direction: column;
		gap: 14px;
		width: 232px;
		padding: 16px 12px 14px;
		border-right: 1px solid var(--line);
		background: var(--panel);
	}

	.settings-side-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 2px 6px 0 8px;
	}

	.settings-side-top h2 {
		color: var(--text);
		font-size: 15px;
		font-weight: 600;
	}

	.settings-close {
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

	.settings-close:hover {
		background: var(--overlay-2);
		color: var(--text);
	}

	.settings-close:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 1px;
	}

	.settings-search {
		display: flex;
		align-items: center;
		gap: 7px;
		height: 32px;
		padding: 0 9px;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: var(--overlay-1);
		color: var(--text-faint);
		transition:
			border-color 140ms ease,
			background-color 140ms ease;
	}

	.settings-search:focus-within {
		border-color: var(--line-strong);
		background: var(--overlay-2);
	}

	.settings-search input {
		flex: 1;
		min-width: 0;
		height: 100%;
		padding: 0;
		border: none;
		outline: none;
		background: transparent;
		color: var(--text);
		font-size: 12px;
	}

	.settings-search input::placeholder {
		color: var(--text-faint);
	}

	.settings-search input::-webkit-search-cancel-button {
		display: none;
	}

	.settings-nav {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.settings-nav button {
		display: flex;
		align-items: center;
		gap: 9px;
		width: 100%;
		height: 32px;
		padding: 0 9px;
		border: none;
		border-radius: 7px;
		background: transparent;
		color: var(--text-muted);
		font-size: 12.5px;
		text-align: left;
		cursor: pointer;
		transition:
			background-color 120ms ease,
			color 120ms ease;
	}

	.settings-nav button:hover {
		background: var(--overlay-1);
		color: var(--text-soft);
	}

	.settings-nav button.is-on {
		background: var(--overlay-2);
		color: var(--text);
	}

	.settings-nav button:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: -1px;
	}

	.settings-none {
		padding: 10px 9px;
		color: var(--text-faint);
		font-size: 11.5px;
		line-height: 1.5;
	}

	.settings-version {
		margin-top: auto;
		padding: 0 9px;
		color: var(--text-faint);
		font-size: 10.5px;
		letter-spacing: 0.02em;
	}

	.settings-main {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
	}

	.settings-heading {
		flex: none;
		padding: 24px 30px 12px;
	}

	.settings-heading h2 {
		color: var(--text);
		font-size: 20px;
		font-weight: 600;
		letter-spacing: -0.01em;
	}

	.settings-heading p {
		margin-top: 5px;
		color: var(--text-muted);
		font-size: 12px;
		line-height: 1.55;
	}

	.settings-content {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 6px 30px 30px;
	}

	.settings-group + .settings-group {
		margin-top: 24px;
		padding-top: 24px;
		border-top: 1px solid var(--line);
	}

	.setting {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 24px;
		padding: 15px 0;
		border-bottom: 1px solid var(--line);
	}

	.setting:last-child {
		border-bottom: none;
		padding-bottom: 4px;
	}

	.setting-copy {
		min-width: 0;
	}

	.setting-copy h3 {
		color: var(--text);
		font-size: 13px;
		font-weight: 600;
	}

	.setting-copy p {
		margin-top: 3px;
		color: var(--text-faint);
		font-size: 11.5px;
		line-height: 1.5;
	}

	.segmented {
		display: flex;
		flex: none;
		gap: 2px;
		padding: 3px;
		border: 1px solid var(--line);
		border-radius: 9px;
		background: var(--overlay-1);
	}

	.segmented button {
		display: flex;
		align-items: center;
		gap: 5px;
		height: 27px;
		padding: 0 10px;
		border: none;
		border-radius: 6px;
		background: transparent;
		color: var(--text-muted);
		font-size: 11.5px;
		cursor: pointer;
		transition:
			background-color 140ms ease,
			color 140ms ease;
	}

	.segmented button:hover {
		color: var(--text-soft);
	}

	.segmented button.is-on {
		background: var(--raised);
		color: var(--text);
		box-shadow: 0 1px 2px rgba(0, 0, 0, 0.18);
	}

	.segmented button:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 1px;
	}

	.select-wrap {
		position: relative;
		flex: none;
		width: 260px;
	}

	.select-wrap select {
		width: 100%;
		height: 34px;
		padding: 0 30px 0 10px;
		overflow: hidden;
		border: 1px solid var(--line);
		border-radius: 8px;
		outline: none;
		background: var(--overlay-1);
		color: var(--text-soft);
		font-size: 11.5px;
		text-overflow: ellipsis;
		white-space: nowrap;
		appearance: none;
		cursor: pointer;
		transition:
			border-color 140ms ease,
			background-color 140ms ease;
	}

	.select-wrap select:hover {
		border-color: var(--line-strong);
	}

	.select-wrap select:focus-visible {
		border-color: var(--text-muted);
		background: var(--overlay-2);
	}

	.select-chevron {
		position: absolute;
		top: 50%;
		right: 9px;
		display: grid;
		place-items: center;
		color: var(--text-faint);
		pointer-events: none;
		transform: translateY(-50%);
	}

	.font-preview {
		margin-top: 22px;
		padding: 15px 17px;
		border: 1px solid var(--line);
		border-radius: 12px;
		background: var(--overlay-1);
	}

	.font-preview-label {
		color: var(--text-faint);
		font-size: 10.5px;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}

	.font-preview-screen {
		margin-top: 8px;
		color: var(--text);
		font-family: var(--font);
		font-size: 15px;
	}

	.font-preview-editor {
		margin-top: 7px;
		color: var(--text-muted);
		font-family: var(--editor-font);
		font-size: 13px;
		line-height: 1.65;
	}

	.settings-form {
		display: flex;
		flex-direction: column;
		gap: 11px;
		margin-top: 14px;
	}

	.group-title {
		display: flex;
		align-items: center;
		gap: 7px;
		color: var(--text);
		font-size: 13px;
		font-weight: 600;
	}

	.group-copy {
		margin-top: 5px;
		color: var(--text-muted);
		font-size: 11.5px;
		line-height: 1.55;
	}

	.group-copy code {
		padding: 1px 4px;
		border-radius: 4px;
		background: var(--overlay-2);
		font-family: var(--editor-font);
		font-size: 10.5px;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.field > span {
		color: var(--text-muted);
		font-size: 11.5px;
	}

	.field em {
		color: var(--text-faint);
		font-style: normal;
	}

	.field input {
		height: 36px;
		padding: 0 10px;
		border: 1px solid var(--line);
		border-radius: 8px;
		outline: none;
		background: var(--overlay-1);
		color: var(--text);
		font-size: 12px;
		transition:
			border-color 140ms ease,
			background-color 140ms ease;
	}

	.field input:hover {
		border-color: var(--line-strong);
	}

	.field input:focus {
		border-color: var(--text-muted);
		background: var(--overlay-2);
	}

	.field input::placeholder {
		color: var(--text-faint);
	}

	.inline-field {
		display: flex;
		gap: 8px;
	}

	.inline-field input {
		flex: 1;
		min-width: 0;
	}

	.name-form {
		margin-top: 12px;
	}

	.button-subtle {
		border: 1px solid var(--line);
		background: var(--overlay-1);
		color: var(--text-soft);
	}

	.button-subtle:hover {
		border-color: var(--line-strong);
		background: var(--overlay-2);
	}

	.button-quiet {
		border: 1px solid var(--line);
		background: transparent;
		color: var(--text-muted);
	}

	.button-quiet:hover {
		border-color: #6d3d3a;
		color: #ff8f87;
	}

	.sync-card {
		display: flex;
		flex-direction: column;
		gap: 10px;
		margin-top: 16px;
		padding: 16px;
		border: 1px solid var(--line);
		border-radius: 14px;
		background: var(--overlay-1);
	}

	.sync-card-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		color: var(--text-muted);
		font-size: 10.5px;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}

	.copy-button {
		display: flex;
		align-items: center;
		gap: 5px;
		padding: 4px 7px;
		border: 1px solid var(--line);
		border-radius: 6px;
		background: transparent;
		color: var(--text-muted);
		font-size: 10.5px;
		letter-spacing: 0;
		text-transform: none;
		cursor: pointer;
		transition:
			background-color 140ms ease,
			color 140ms ease,
			border-color 140ms ease;
	}

	.copy-button:hover {
		border-color: var(--line-strong);
		background: var(--overlay-2);
		color: var(--text);
	}

	.sync-code {
		padding: 10px 12px;
		border: 1px dashed var(--line-strong);
		border-radius: 8px;
		background: var(--bg);
		color: var(--text);
		font-family: var(--editor-font);
		font-size: 12px;
		letter-spacing: 0.05em;
		line-height: 1.65;
		word-break: break-all;
		user-select: all;
	}

	.sync-status-line {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
	}

	.sync-pill {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		color: var(--text-muted);
		font-size: 11px;
	}

	.sync-dot {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--text-faint);
	}

	.sync-pill.is-live .sync-dot {
		background: #7cc394;
		box-shadow: 0 0 0 3px rgba(124, 195, 148, 0.12);
	}

	.sync-pill.is-error .sync-dot {
		background: #ff8f87;
		box-shadow: 0 0 0 3px rgba(255, 143, 135, 0.12);
	}

	.switch {
		position: relative;
		flex: none;
		width: 34px;
		height: 20px;
		padding: 0;
		border: 1px solid var(--line-strong);
		border-radius: 999px;
		background: var(--overlay-2);
		cursor: pointer;
		transition:
			background-color 140ms ease,
			border-color 140ms ease;
	}

	.switch span {
		position: absolute;
		top: 50%;
		left: 2px;
		width: 14px;
		height: 14px;
		border-radius: 50%;
		background: var(--text-muted);
		transform: translateY(-50%);
		transition:
			transform 140ms ease,
			background-color 140ms ease;
	}

	.switch.is-on {
		border-color: #7cc394;
		background: rgba(124, 195, 148, 0.18);
	}

	.switch.is-on span {
		background: #7cc394;
		transform: translate(14px, -50%);
	}

	.relay-kind {
		color: var(--text-faint);
		font-size: 10.5px;
	}

	.sync-relay-url {
		overflow: hidden;
		color: var(--text-faint);
		font-family: var(--editor-font);
		font-size: 10.5px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.sync-qr {
		display: grid;
		place-items: center;
		align-self: center;
		width: 196px;
		height: 196px;
		padding: 8px;
		border-radius: 12px;
		background: #ffffff;
	}

	.sync-qr img {
		display: block;
		width: 180px;
		height: 180px;
		border-radius: 4px;
	}

	.sync-qr-empty {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		border-radius: 6px;
		background: #f0f0f0;
		color: #a0a0a0;
	}

	.sync-qr-copy {
		color: var(--text-faint);
		font-size: 10.5px;
		line-height: 1.5;
		text-align: center;
	}

	.copy-link {
		align-self: center;
		padding: 0;
		border: none;
		background: transparent;
		color: var(--text-muted);
		font-size: 11px;
		text-decoration: underline;
		text-underline-offset: 2px;
		cursor: pointer;
	}

	.copy-link:hover {
		color: var(--text);
	}

	.device-count {
		flex: none;
		color: var(--text-faint);
		font-size: 11px;
	}

	.device-list {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin: 2px 0 0;
		padding: 0;
		list-style: none;
	}

	.device-list li {
		display: flex;
		align-items: center;
		gap: 7px;
		min-width: 0;
		color: var(--text-soft);
		font-size: 12px;
	}

	.device-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.device-state {
		flex: none;
		margin-left: auto;
		color: var(--text-faint);
		font-size: 10.5px;
	}

	.sync-devices-setting {
		border-bottom: none;
	}

	.is-spinning {
		display: inline-flex;
		animation: spin 900ms linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	.file-pick {
		position: relative;
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 38px;
		padding: 0 11px;
		border: 1px dashed var(--line-strong);
		border-radius: 8px;
		color: var(--text-muted);
		font-size: 11.5px;
		cursor: pointer;
		transition:
			border-color 140ms ease,
			background-color 140ms ease,
			color 140ms ease;
	}

	.file-pick:hover {
		border-color: var(--text-muted);
		background: var(--overlay-1);
		color: var(--text-soft);
	}

	.file-pick:focus-within {
		outline: 1px solid var(--text-muted);
		outline-offset: 2px;
	}

	.file-pick span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.file-pick input {
		position: absolute;
		width: 1px;
		height: 1px;
		opacity: 0;
		pointer-events: none;
	}

	.form-actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		margin-top: 2px;
	}

	.button {
		display: flex;
		align-items: center;
		gap: 6px;
		height: 34px;
		padding: 0 13px;
		border-radius: 8px;
		font-size: 12px;
		font-weight: 500;
		cursor: pointer;
		transition:
			opacity 140ms ease,
			background-color 140ms ease,
			color 140ms ease,
			transform 140ms ease;
	}

	.button-primary {
		border: 1px solid var(--text);
		background: var(--text);
		color: var(--bg);
	}

	.button-primary:hover {
		opacity: 0.88;
	}

	.button:active {
		transform: scale(0.97);
	}

	.button:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 2px;
	}

	.button:disabled {
		opacity: 0.5;
		cursor: default;
	}

	.settings-error {
		color: #ff8f87;
		font-size: 11.5px;
		line-height: 1.5;
	}

	.settings-success {
		color: #8fc9a2;
		font-size: 11.5px;
		line-height: 1.5;
	}

	.settings-hint {
		margin-top: 18px;
		padding-top: 14px;
		border-top: 1px solid var(--line);
		color: var(--text-faint);
		font-size: 11px;
		line-height: 1.6;
	}

	@media (max-width: 720px) {
		.settings-dialog {
			flex-direction: column;
			width: calc(100vw - 16px);
			height: calc(100dvh - 16px);
		}

		.settings-side {
			width: 100%;
			gap: 10px;
			padding: 12px;
			border-right: none;
			border-bottom: 1px solid var(--line);
		}

		.settings-search,
		.settings-version {
			display: none;
		}

		.settings-nav {
			flex-direction: row;
			overflow-x: auto;
			padding-bottom: 2px;
		}

		.settings-nav button {
			flex: none;
			width: auto;
			padding: 0 10px;
			white-space: nowrap;
		}

		.settings-heading {
			padding: 16px 18px 8px;
		}

		.settings-content {
			padding: 4px 18px 20px;
		}

		.setting {
			flex-direction: column;
			align-items: flex-start;
			gap: 10px;
		}

		.select-wrap {
			width: 100%;
		}
	}
</style>
