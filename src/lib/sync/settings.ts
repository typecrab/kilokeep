import { formatSyncCode, isValidSyncCode, randomId } from './code';

export const SYNC_SETTINGS_KEY = 'kilokeep-sync-v2';

export type SyncSettings = {
	enabled: boolean;
	deviceId: string;
	deviceName: string;
	/** The readable 40-character room code, formatted with hyphens. */
	code: string;
	/** The resolved y-webrtc signalling server URL. */
	relay: string;
	/** True when the server was chosen automatically. */
	automatic: boolean;
	/** Publish changes as they happen instead of only on Sync now. */
	autosync: boolean;
};

export function readSyncSettings(): SyncSettings | null {
	if (typeof localStorage === 'undefined') return null;

	try {
		const raw = localStorage.getItem(SYNC_SETTINGS_KEY);
		if (!raw) return null;

		const parsed = JSON.parse(raw) as Partial<SyncSettings>;
		if (parsed.enabled !== true) return null;
		if (typeof parsed.deviceName !== 'string' || !parsed.deviceName.trim()) return null;
		if (typeof parsed.code !== 'string' || !isValidSyncCode(parsed.code)) return null;
		if (typeof parsed.relay !== 'string' || !parsed.relay) return null;

		return {
			enabled: true,
			deviceId:
				typeof parsed.deviceId === 'string' && parsed.deviceId.length >= 8
					? parsed.deviceId
					: randomId(20),
			deviceName: parsed.deviceName.trim(),
			code: formatSyncCode(parsed.code),
			relay: parsed.relay,
			automatic: parsed.automatic === true,
			autosync: parsed.autosync !== false
		};
	} catch {
		return null;
	}
}

export function writeSyncSettings(settings: SyncSettings): void {
	try {
		localStorage.setItem(SYNC_SETTINGS_KEY, JSON.stringify(settings));
	} catch {
		// The live session still syncs; only persistence failed.
	}
}

export function clearSyncSettings(): void {
	try {
		localStorage.removeItem(SYNC_SETTINGS_KEY);
	} catch {
		// Nothing else to clean up.
	}
}
