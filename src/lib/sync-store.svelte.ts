import { formatSyncCode, generateSyncCode, isValidSyncCode } from './sync/code';
import { mergeVaults } from './sync/merge';
import { normalizeSignaling, probeSignaling, resolveSignaling } from './sync/signaling';
import {
	clearSyncSettings,
	readSyncSettings,
	writeSyncSettings,
	type SyncSettings
} from './sync/settings';
import { SyncEngine, type SyncDevice } from './sync/engine';
import type { VaultData } from './types';

type VaultCallbacks = {
	get: () => VaultData;
	set: (vault: VaultData) => void;
};

export const syncState = $state({
	initialized: false,
	enabled: false,
	deviceId: '',
	deviceName: '',
	code: '',
	relay: '',
	automatic: true,
	autosync: true,
	status: 'off',
	error: '',
	devices: [] as SyncDevice[],
	syncing: false
});

let engine: SyncEngine | null = null;
let callbacks: VaultCallbacks | null = null;
let settings: SyncSettings | null = null;
let started = false;

function applySettings(value: SyncSettings | null): void {
	settings = value;
	syncState.enabled = !!value?.enabled;
	syncState.deviceId = value?.deviceId ?? '';
	syncState.deviceName = value?.deviceName ?? '';
	syncState.code = value?.code ?? '';
	syncState.relay = value?.relay ?? '';
	syncState.automatic = value?.automatic ?? true;
	syncState.autosync = value?.autosync ?? true;
}

function resetState(): void {
	applySettings(null);
	syncState.status = 'off';
	syncState.error = '';
	syncState.devices = [];
	syncState.syncing = false;
	syncState.autosync = true;
}

function connect(value: SyncSettings): void {
	engine?.destroy();

	engine = new SyncEngine({
		code: value.code,
		relay: value.relay,
		deviceId: value.deviceId,
		deviceName: value.deviceName,
		onRemote: (remote) => {
			if (!callbacks) return;

			const result = mergeVaults(callbacks.get(), [remote]);
			if (!result.changed) return;

			callbacks.set(result.vault);
			// Send the union back so the other device converges on the same
			// vault, and so adopted sync ids settle everywhere.
			if (syncState.autosync) engine?.publish(result.vault);
			else engine?.trackLocal(result.vault);
		},
		onDevices: (devices) => {
			syncState.devices = devices;
		},
		onStatus: (status, error) => {
			syncState.status = status;
			syncState.error = error ?? '';
		}
	});

	void engine.connect();
	if (callbacks) {
		const vault = callbacks.get();
		engine.trackLocal(vault);
		if (syncState.autosync) engine.publish(vault);
	}
}

export function initSync(value: VaultCallbacks): void {
	callbacks = value;
	syncState.initialized = true;

	const stored = readSyncSettings();
	const unchanged =
		started &&
		((!stored && !syncState.enabled) ||
			(!!stored &&
				syncState.enabled &&
				syncState.code === stored.code &&
				syncState.relay === stored.relay &&
				syncState.deviceId === stored.deviceId &&
				syncState.deviceName === stored.deviceName));

	if (unchanged) return;

	started = true;

	if (!stored) {
		engine?.destroy();
		engine = null;
		resetState();
		return;
	}

	applySettings(stored);
	void start(stored);
}

/**
 * Verifies the stored signalling server before connecting. When it was picked
 * automatically and no longer answers, a fresh public server is chosen and
 * saved, so a dead server does not leave sync stuck in an error state.
 */
async function start(value: SyncSettings): Promise<void> {
	let active = value;

	if (value.automatic) {
		const online = await probeSignaling(value.relay);
		if (!online) {
			try {
				const relay = await resolveSignaling('');
				if (relay !== value.relay) {
					active = { ...value, relay };
					applySettings(active);
					writeSyncSettings(active);
				}
			} catch {
				// Keep the stored relay; the engine reports the issue and the
				// user can pick another one from Settings.
			}
		}
	}

	connect(active);
}

/** Publishes a vault change right away, unless Autosync is off. */
export function publishLocalVault(vault: VaultData): void {
	if (!syncState.enabled) return;

	engine?.trackLocal(vault);
	if (!syncState.autosync) return;
	engine?.publish(vault);
}

export type EnableSyncInput = {
	deviceName: string;
	relay: string;
	code?: string;
};

export async function enableSync(input: EnableSyncInput): Promise<{ code: string; relay: string }> {
	const deviceName = input.deviceName.trim();
	if (!deviceName) throw new Error('Set a device name first.');

	const relayInput = input.relay.trim();
	if (relayInput && !normalizeSignaling(relayInput)) {
		throw new Error('That signalling server URL is not valid.');
	}

	const code = isValidSyncCode(input.code ?? '')
		? formatSyncCode(input.code ?? '')
		: generateSyncCode();
	const relay = await resolveSignaling(relayInput);
	const next: SyncSettings = {
		enabled: true,
		deviceId: settings?.deviceId || syncState.deviceId || cryptoDeviceId(),
		deviceName,
		code,
		relay,
		automatic: !relayInput,
		autosync: settings?.autosync ?? true
	};

	applySettings(next);
	writeSyncSettings(next);
	syncState.error = '';
	syncState.status = 'connecting';
	connect(next);

	return { code, relay };
}

export function disableSync(): void {
	engine?.destroy();
	engine = null;
	clearSyncSettings();
	resetState();
}

/**
 * Pushes the local vault and pulls whatever the other devices published. Only
 * needed while Autosync is off.
 */
export async function syncNow(): Promise<void> {
	if (!syncState.enabled || syncState.syncing) return;

	syncState.syncing = true;
	try {
		const vault = callbacks?.get();
		if (vault) {
			engine?.publish(vault);
			await engine?.flush();
		}

		await engine?.refresh();
	} finally {
		syncState.syncing = false;
	}
}

/** Turns automatic publishing on or off. Incoming changes still apply. */
export function setAutosync(value: boolean): void {
	syncState.autosync = value;

	if (settings) {
		settings = { ...settings, autosync: value };
		writeSyncSettings(settings);
	}

	if (value) {
		const vault = callbacks?.get();
		if (vault) engine?.publish(vault);
	}
}

/** Measures a round trip to another device. Null means no response. */
export async function pingDevice(deviceId: string): Promise<number | null> {
	if (!syncState.enabled || !engine) return null;
	return engine.ping(deviceId);
}

export function updateDeviceName(deviceName: string): void {
	const name = deviceName.trim();
	if (!name || !settings) return;

	settings = { ...settings, deviceName: name };
	writeSyncSettings(settings);
	syncState.deviceName = name;
	engine?.updateDeviceName(name);

	const vault = callbacks?.get();
	if (vault) engine?.publish(vault);
}

export function syncLink(code: string, relay: string): string {
	const origin = typeof window === 'undefined' ? 'https://kilokeep.app' : window.location.origin;
	return `${origin}/setupsync#code=${encodeURIComponent(code)}&relay=${encodeURIComponent(relay)}`;
}

function cryptoDeviceId(): string {
	const bytes = new Uint8Array(18);
	if (globalThis.crypto?.getRandomValues) {
		globalThis.crypto.getRandomValues(bytes);
	} else {
		for (let index = 0; index < bytes.length; index += 1) {
			bytes[index] = Math.floor(Math.random() * 256);
		}
	}

	return `device-${Array.from(bytes)
		.map((byte) => byte.toString(16).padStart(2, '0'))
		.join('')}`;
}
