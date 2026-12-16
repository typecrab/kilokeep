import type { Doc, Map as YMap } from 'yjs';
import type { WebrtcProvider } from 'y-webrtc';
import type { VaultData } from '../types';
import { normalizeSyncCode, randomId, syncRoomId } from './code';
import { decryptSyncPayload, encryptSyncPayload } from './crypto';
import { mergeVaults, normalizeSyncVault } from './merge';
import { probeSignaling } from './signaling';

export type SyncStatus = 'off' | 'connecting' | 'live' | 'error';

/** A device is either on the newest merged vault or behind it. */
export type SyncVersion = 'latest' | 'older';

export type SyncDevice = {
	id: string;
	name: string;
	updated: number;
	self: boolean;
	online: boolean;
	version: SyncVersion;
};

export type SyncEngineOptions = {
	code: string;
	/** y-webrtc signalling server. Vault data never passes through it. */
	relay: string;
	deviceId: string;
	deviceName: string;
	onRemote: (vault: VaultData, device: SyncDevice) => void;
	onDevices: (devices: SyncDevice[]) => void;
	onStatus: (status: SyncStatus, error?: string) => void;
};

/** Field prefix for each device inside the shared Yjs map. */
const FIELD = 'dev:';
const MAP_NAME = 'kilokeep-v1';
const PUBLISH_DELAY = 450;
const CONNECT_CHECK_DELAY = 2500;
const PING_TIMEOUT = 5000;

type DeviceRecord = {
	name?: unknown;
	updated?: unknown;
	vault?: unknown;
};

type PingMessage = {
	from?: unknown;
	to?: unknown;
	nonce?: unknown;
	at?: unknown;
};

type AwarenessEntry = {
	kilokeep?: {
		id?: unknown;
		name?: unknown;
	};
	kilokeepPing?: PingMessage;
	kilokeepPong?: PingMessage;
};

type SignalingConn = {
	on?: (event: string, callback: () => void) => void;
	connected?: boolean;
};

function vaultSignature(vault: VaultData): string {
	const notes = [...vault.notes].sort((a, b) => a.uid.localeCompare(b.uid));
	return JSON.stringify(
		notes.map((note) => [
			note.uid,
			note.updated,
			note.kind,
			note.title,
			note.body,
			note.progress,
			note.due,
			note.until,
			note.color,
			note.deletedAt,
			[...note.tags].map((tag) => tag.toLowerCase()).sort()
		])
	);
}

export class SyncEngine {
	private options: SyncEngineOptions;
	private doc: Doc | null = null;
	private provider: WebrtcProvider | null = null;
	private map: YMap<unknown> | null = null;
	private devices = new Map<string, SyncDevice>();
	private vaults = new Map<string, VaultData>();
	private names = new Map<string, string>();
	private updated = new Map<string, number>();
	private online = new Set<string>();
	private seen = new Map<string, string>();
	private lastPingNonce = new Map<string, string>();
	private pendingPings = new Map<
		string,
		{ started: number; resolve: (milliseconds: number | null) => void }
	>();
	private publishTimer: ReturnType<typeof setTimeout> | null = null;
	private connectTimer: ReturnType<typeof setTimeout> | null = null;
	private pending: VaultData | null = null;
	private publishing = Promise.resolve();
	private destroyed = false;

	constructor(options: SyncEngineOptions) {
		this.options = options;
	}

	async connect(): Promise<void> {
		this.options.onStatus('connecting');

		try {
			const [yjs, webrtc] = await Promise.all([import('yjs'), import('y-webrtc')]);
			if (this.destroyed) return;

			const doc = new yjs.Doc();
			const room = await syncRoomId(this.options.code);
			const provider = new webrtc.WebrtcProvider(room, doc, {
				// Encrypts the room name and every signalling message with the code.
				password: normalizeSyncCode(this.options.code),
				signaling: [this.options.relay],
				maxConns: 20
			});

			this.doc = doc;
			this.provider = provider;

			this.trackSelf();
			provider.awareness.setLocalStateField('kilokeep', {
				id: this.options.deviceId,
				name: this.options.deviceName
			});
			provider.awareness.on('change', () => this.handleAwareness());

			provider.on('synced', ({ synced }) => {
				if (this.destroyed) return;
				if (synced) this.options.onStatus('live');
			});

			let signalingUp = false;
			const markLive = () => {
				if (this.destroyed) return;
				signalingUp = true;
				this.options.onStatus('live');
			};

			for (const conn of provider.signalingConns as SignalingConn[]) {
				conn.on?.('connect', markLive);
				if (conn.connected) markLive();
			}

			// One Yjs map for the room: each device owns a single encrypted entry.
			const map = doc.getMap<unknown>(MAP_NAME);
			this.map = map;
			map.observe((event) => {
				for (const key of event.keysChanged as Set<string>) {
					if (key.startsWith(FIELD)) void this.accept(key.slice(FIELD.length));
				}
			});

			// Process anything that was already in the document.
			map.forEach((_value, key) => {
				if (key.startsWith(FIELD)) void this.accept(key.slice(FIELD.length));
			});

			this.handleAwareness();
			if (this.pending) void this.flush();

			this.connectTimer = setTimeout(() => {
				this.connectTimer = null;
				if (this.destroyed || signalingUp) return;

				void probeSignaling(this.options.relay).then((online) => {
					if (this.destroyed || signalingUp) return;
					if (online) this.options.onStatus('live');
					else
						this.options.onStatus(
							'error',
							'No signalling server answered yet. It will keep retrying in the background.'
						);
				});
			}, CONNECT_CHECK_DELAY);
		} catch (error) {
			this.options.onStatus(
				'error',
				error instanceof Error ? error.message : 'Could not start WebRTC sync.'
			);
		}
	}

	private trackSelf(): void {
		this.names.set(this.options.deviceId, this.options.deviceName);
		this.updated.set(this.options.deviceId, Date.now());
		this.online.add(this.options.deviceId);
		this.recomputeDevices();
	}

	updateDeviceName(name: string): void {
		this.options.deviceName = name;
		this.trackSelf();
		this.provider?.awareness.setLocalStateField('kilokeep', {
			id: this.options.deviceId,
			name
		});
	}

	/** Recomputes online state and whether each device has the merged vault. */
	private recomputeDevices(): void {
		const ids = new Set<string>([this.options.deviceId, ...this.online, ...this.vaults.keys()]);
		const union = mergeVaults({ notes: [], nextId: 0 }, [...this.vaults.values()]);
		const latest = vaultSignature(union.vault);

		const next = new Map<string, SyncDevice>();
		for (const id of ids) {
			const vault = this.vaults.get(id);
			next.set(id, {
				id,
				name:
					id === this.options.deviceId
						? this.options.deviceName
						: (this.names.get(id) ?? 'Unnamed device'),
				updated: this.updated.get(id) ?? 0,
				self: id === this.options.deviceId,
				online: id === this.options.deviceId || this.online.has(id),
				version: !vault
					? id === this.options.deviceId
						? 'latest'
						: 'older'
					: vaultSignature(vault) === latest
						? 'latest'
						: 'older'
			});
		}

		this.devices = next;
		this.options.onDevices(
			[...next.values()].sort((a, b) => {
				if (a.online !== b.online) return a.online ? -1 : 1;
				if (a.self !== b.self) return a.self ? -1 : 1;
				return a.name.localeCompare(b.name);
			})
		);
	}

	private handleAwareness(): void {
		this.online.clear();
		this.online.add(this.options.deviceId);

		const awareness = this.provider?.awareness;
		if (awareness) {
			for (const state of awareness.getStates().values()) {
				const entry = state as AwarenessEntry | null | undefined;
				const info = entry?.kilokeep;
				if (info && typeof info.id === 'string') {
					this.online.add(info.id);
					if (typeof info.name === 'string' && info.name.trim()) {
						this.names.set(info.id, info.name.trim());
					}
				}

				this.handlePing(entry);
			}
		}

		this.recomputeDevices();
	}

	private handlePing(entry: AwarenessEntry | null | undefined): void {
		if (!entry) return;

		const ping = entry.kilokeepPing;
		if (
			ping &&
			typeof ping.from === 'string' &&
			typeof ping.nonce === 'string' &&
			ping.to === this.options.deviceId &&
			ping.from !== this.options.deviceId &&
			this.lastPingNonce.get(ping.from) !== ping.nonce
		) {
			this.lastPingNonce.set(ping.from, ping.nonce);
			this.provider?.awareness.setLocalStateField('kilokeepPong', {
				from: this.options.deviceId,
				to: ping.from,
				nonce: ping.nonce,
				at: Date.now()
			});
		}

		const pong = entry.kilokeepPong;
		if (pong && typeof pong.nonce === 'string' && pong.to === this.options.deviceId) {
			const pending = this.pendingPings.get(pong.nonce);
			if (pending) {
				this.pendingPings.delete(pong.nonce);
				pending.resolve(Date.now() - pending.started);
			}
		}
	}

	/**
	 * Measures a round trip to another device over its live WebRTC data
	 * channel. Returns null when the device does not answer in time.
	 */
	ping(targetId: string): Promise<number | null> {
		if (targetId === this.options.deviceId) return Promise.resolve(0);

		const awareness = this.provider?.awareness;
		if (!awareness || this.destroyed) return Promise.resolve(null);

		const nonce = randomId(12);
		return new Promise((resolve) => {
			const timer = setTimeout(() => {
				if (!this.pendingPings.delete(nonce)) return;
				resolve(null);
			}, PING_TIMEOUT);

			this.pendingPings.set(nonce, {
				started: Date.now(),
				resolve: (milliseconds) => {
					clearTimeout(timer);
					resolve(milliseconds);
				}
			});

			awareness.setLocalStateField('kilokeepPing', {
				from: this.options.deviceId,
				to: targetId,
				nonce,
				at: Date.now()
			});
		});
	}

	/**
	 * Records the local vault without publishing it, so the version labels stay
	 * accurate while Autosync is off.
	 */
	trackLocal(vault: VaultData): void {
		if (this.destroyed) return;
		this.vaults.set(this.options.deviceId, vault);
		this.recomputeDevices();
	}

	/** Queues the local vault for an encrypted write. */
	publish(vault: VaultData): void {
		if (this.destroyed) return;

		this.pending = vault;
		if (this.publishTimer) clearTimeout(this.publishTimer);
		this.publishTimer = setTimeout(() => {
			this.publishTimer = null;
			void this.flush();
		}, PUBLISH_DELAY);
	}

	async flush(): Promise<void> {
		// Keep the queued vault until the document is ready; connect() flushes
		// again once the Yjs map exists.
		if (this.destroyed || !this.map) return;

		const vault = this.pending;
		if (!vault) return;
		this.pending = null;

		this.publishing = this.publishing
			.catch(() => {})
			.then(async () => {
				if (this.destroyed || !this.map) return;

				const payload = await encryptSyncPayload(this.options.code, {
					name: this.options.deviceName,
					updated: Date.now(),
					vault
				});
				if (this.destroyed || !this.map) return;

				this.map.set(`${FIELD}${this.options.deviceId}`, payload);
				this.vaults.set(this.options.deviceId, vault);
				this.updated.set(this.options.deviceId, Date.now());
				this.recomputeDevices();
			})
			.catch(() => {
				this.options.onStatus('error', 'Could not encrypt the vault for sync.');
			});

		await this.publishing;
	}

	private async accept(id: string): Promise<void> {
		const map = this.map;
		if (!map) return;

		const value = map.get(`${FIELD}${id}`);
		if (typeof value !== 'string') return;
		if (this.seen.get(id) === value) return;
		this.seen.set(id, value);

		try {
			const payload = await decryptSyncPayload(this.options.code, value);
			if (this.destroyed) return;
			if (typeof payload !== 'object' || payload === null) return;

			const decoded = payload as DeviceRecord;
			const name =
				typeof decoded.name === 'string' && decoded.name.trim()
					? decoded.name.trim()
					: 'Unnamed device';
			const vault = normalizeSyncVault(decoded.vault);

			this.names.set(id, name);
			this.updated.set(id, typeof decoded.updated === 'number' ? decoded.updated : Date.now());
			if (vault) this.vaults.set(id, vault);
			this.recomputeDevices();

			const device = this.devices.get(id);
			if (!device) return;

			if (device.self) {
				this.options.onStatus('live');
				return;
			}

			if (vault) this.options.onRemote(vault, device);
		} catch {
			// A payload from another code or a malformed write. Ignore it.
			this.seen.delete(id);
		}
	}

	/** Re-reads the shared map and reports the signalling state. */
	async refresh(): Promise<void> {
		if (this.destroyed || !this.map) return;

		this.map.forEach((_value, key) => {
			if (key.startsWith(FIELD)) void this.accept(key.slice(FIELD.length));
		});

		const connected = ((this.provider?.signalingConns ?? []) as SignalingConn[]).some(
			(conn) => conn.connected
		);
		const online = connected || (await probeSignaling(this.options.relay));
		if (this.destroyed) return;
		if (online) this.options.onStatus('live');
		else this.options.onStatus('error', 'The signalling server is not answering right now.');
	}

	destroy(): void {
		this.destroyed = true;
		if (this.publishTimer) clearTimeout(this.publishTimer);
		if (this.connectTimer) clearTimeout(this.connectTimer);
		this.publishTimer = null;
		this.connectTimer = null;
		this.pending = null;

		for (const pending of this.pendingPings.values()) pending.resolve(null);
		this.pendingPings.clear();

		try {
			this.provider?.destroy();
		} catch {
			// Already detached.
		}

		try {
			this.doc?.destroy();
		} catch {
			// Already destroyed.
		}

		this.provider = null;
		this.doc = null;
		this.map = null;
	}
}
