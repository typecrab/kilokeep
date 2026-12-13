import { Dexie, type Table } from 'dexie';
import type { VaultRecord } from './types';

const DB_NAME = 'kilokeep';

export const VAULT_ID = 'default';

class KiloKeepDatabase extends Dexie {
	vaults!: Table<VaultRecord, string>;

	constructor() {
		super(DB_NAME);
		this.version(3).stores({ vaults: 'id' });
	}
}

export const db = new KiloKeepDatabase();

/**
 * Opens the vault database, recovering from an incompatible schema left by an
 * older build. Without this, Dexie throws a `VersionError` on every read and
 * write and the app silently loses the ability to save anything.
 */
export async function openDatabase(): Promise<void> {
	try {
		await db.open();
	} catch (error) {
		const name = error instanceof Error ? error.name : '';
		if (name === 'VersionError' || name === 'SchemaError' || name === 'UpgradeError') {
			console.warn('KiloKeep: resetting an incompatible local database');
			await db.delete();
			await db.open();
			return;
		}
		throw error;
	}
}
