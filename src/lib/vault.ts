import { nextNoteId, normalizeNotes } from './notes';
import type { VaultData } from './types';

export const VAULT_FILE_FORMAT = 'kilokeep-vault';
export const VAULT_FILE_VERSION = 2;
export const VAULT_FILE_EXTENSION = '.kilokeepvault';

function parsePayload(value: unknown): VaultData {
	let rawNotes: unknown = value;
	let rawNext: unknown = null;

	if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
		const record = value as { notes?: unknown; nextId?: unknown };
		rawNotes = record.notes;
		rawNext = record.nextId;
	}

	if (!Array.isArray(rawNotes)) throw new Error('Bad payload');

	const notes = normalizeNotes(rawNotes);
	const storedNext =
		typeof rawNext === 'number' && Number.isInteger(rawNext) && rawNext >= 0 ? rawNext : 0;

	return {
		notes,
		nextId: Math.max(storedNext, nextNoteId(notes))
	};
}

/** Serializes the vault for IndexedDB. */
export function serializeVault(value: VaultData): string {
	return JSON.stringify({ notes: value.notes, nextId: value.nextId });
}

export function deserializeVault(raw: string): VaultData {
	return parsePayload(JSON.parse(raw));
}

/** Serializes a readable `.kilokeepvault` backup file. */
export function serializeVaultFile(value: VaultData): string {
	return JSON.stringify(
		{
			format: VAULT_FILE_FORMAT,
			version: VAULT_FILE_VERSION,
			exportedAt: new Date().toISOString(),
			notes: value.notes,
			nextId: value.nextId
		},
		null,
		2
	);
}

export function deserializeVaultFile(raw: string): VaultData {
	let parsed: unknown;

	try {
		parsed = JSON.parse(raw);
	} catch {
		throw new Error('That file is not a KiloKeep vault.');
	}

	if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
		throw new Error('That file is not a KiloKeep vault.');
	}

	const record = parsed as { format?: unknown; version?: unknown };
	if (record.format !== VAULT_FILE_FORMAT || record.version !== VAULT_FILE_VERSION) {
		throw new Error('That file is not a KiloKeep vault.');
	}

	return parsePayload(parsed);
}
