import { normalizeNotes } from '../notes';
import type { Note, VaultData } from '../types';

export type MergeResult = {
	vault: VaultData;
	added: number;
	updated: number;
	removed: number;
	changed: boolean;
};

function contentKey(note: Note): string {
	return JSON.stringify([
		note.kind,
		note.title,
		note.body,
		note.progress,
		note.due,
		note.until,
		note.color,
		[...note.tags].map((tag) => tag.toLowerCase()).sort()
	]);
}

function cloneNote(note: Note): Note {
	return { ...note, tags: [...note.tags] };
}

/**
 * Union of two vaults. Items are matched first by their stable sync id. A
 * remote copy that only matches by content (an older vault that predates sync
 * ids) is folded into the local note and both sides adopt one shared id, so a
 * later edit updates that note instead of forking into a second one.
 */
export function mergeVaults(primary: VaultData, others: VaultData[]): MergeResult {
	const notes: Note[] = [];
	const byUid = new Map<string, number>();
	const byContent = new Map<string, number[]>();
	const usedIds = new Set<number>();

	let nextId = Math.max(primary.nextId, 0);
	let added = 0;
	let updated = 0;
	let removed = 0;

	function index(at: number): void {
		const note = notes[at];
		byUid.set(note.uid, at);

		const key = contentKey(note);
		const list = byContent.get(key);
		if (list) list.push(at);
		else byContent.set(key, [at]);
	}

	function unindex(at: number): void {
		const note = notes[at];
		if (byUid.get(note.uid) === at) byUid.delete(note.uid);

		const key = contentKey(note);
		const list = byContent.get(key);
		if (!list) return;

		const found = list.indexOf(at);
		if (found !== -1) list.splice(found, 1);
		if (list.length === 0) byContent.delete(key);
	}

	/** Local notes keep their identity; only their numeric id is made unique. */
	function addLocal(note: Note): void {
		const copy = cloneNote(note);

		while (usedIds.has(copy.id)) copy.id += 1;
		usedIds.add(copy.id);
		nextId = Math.max(nextId, copy.id + 1);

		notes.push(copy);
		index(notes.length - 1);
	}

	/** Replaces a note's content in place, keeping its numeric id. */
	function replace(at: number, note: Note, uid: string): void {
		const existing = notes[at];
		const copy = cloneNote(note);

		copy.id = existing.id;
		copy.uid = uid;

		unindex(at);
		notes[at] = copy;
		index(at);
	}

	function addRemote(note: Note, sourceNextId: number): void {
		nextId = Math.max(nextId, sourceNextId);

		const uidIndex = byUid.get(note.uid);
		if (uidIndex !== undefined) {
			const existing = notes[uidIndex];
			if (note.updated > existing.updated) {
				replace(uidIndex, note, note.uid);
				updated += 1;
			}
			return;
		}

		const key = contentKey(note);
		const candidates = byContent.get(key);
		if (candidates && candidates.length > 0) {
			const indexAt =
				candidates.find((candidate) => notes[candidate].id === note.id) ?? candidates[0];
			const existing = notes[indexAt];
			// Both devices pick the same winner, so the next publish settles on
			// one sync id for this note.
			const uid = existing.uid < note.uid ? existing.uid : note.uid;

			if (note.updated > existing.updated) {
				replace(indexAt, note, uid);
				updated += 1;
			} else if (existing.uid !== uid) {
				unindex(indexAt);
				existing.uid = uid;
				index(indexAt);
				updated += 1;
			}

			removed += 1;
			return;
		}

		const copy = cloneNote(note);
		let id = copy.id;
		while (usedIds.has(id)) id += 1;
		copy.id = id;
		usedIds.add(id);
		nextId = Math.max(nextId, id + 1);

		notes.push(copy);
		index(notes.length - 1);
		added += 1;
	}

	for (const note of primary.notes) addLocal(note);

	for (const vault of others) {
		nextId = Math.max(nextId, vault.nextId);
		for (const note of vault.notes) addRemote(note, vault.nextId);
	}

	return {
		vault: { notes, nextId },
		added,
		updated,
		removed,
		// New items, newer content, and adopted sync ids all need another publish.
		changed: added > 0 || updated > 0
	};
}

/** Safely reads the vault part of a decrypted sync payload. */
export function normalizeSyncVault(value: unknown): VaultData | null {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;

	const record = value as { notes?: unknown; nextId?: unknown };
	if (!Array.isArray(record.notes)) return null;

	const notes = normalizeNotes(record.notes);
	const storedNext =
		typeof record.nextId === 'number' && Number.isInteger(record.nextId) && record.nextId >= 0
			? record.nextId
			: 0;

	return {
		notes,
		nextId: Math.max(
			storedNext,
			notes.reduce((max, note) => Math.max(max, note.id + 1), 0)
		)
	};
}
