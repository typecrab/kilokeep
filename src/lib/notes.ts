import { stripMarkdown } from './markdown';
import { randomId } from './sync/code';
import { normalizeTag } from './tags';
import type { Note } from './types';

const seedTime = Date.now();
/** Every device seeds the same welcome note, so it needs one shared sync id. */
const SEED_UID = 'seed-welcome-v1';

export function createNoteUid(): string {
	return randomId(20);
}

export function seedNotes(): Note[] {
	return [
		{
			id: 0,
			uid: SEED_UID,
			kind: 'note',
			title: 'Welcome to KiloKeep',
			body:
				'This is your local KiloKeep vault. Everything you write is saved to this browser and never leaves the device.\n\n' +
				'Open a note from the list and it appears on the right. Close it with Escape or the × on the left.\n\n' +
				'Tasks work the same way, but they have a checkbox and an optional due date.',
			updated: seedTime - 1000 * 60,
			progress: 0,
			due: null,
			until: null,
			color: null,
			tags: ['welcome'],
			deletedAt: 0,
			deletedBy: ''
		}
	];
}

function readId(value: unknown): number | null {
	if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value;
	if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value);
	return null;
}

function readUid(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const uid = value.trim().replace(/[^A-Za-z0-9_-]/g, '');
	return uid.length >= 8 && uid.length <= 80 ? uid : null;
}

export function isNote(value: unknown): value is Note {
	if (typeof value !== 'object' || value === null) return false;

	const note = value as Record<string, unknown>;
	return (
		readId(note.id) !== null &&
		typeof note.title === 'string' &&
		typeof note.body === 'string' &&
		typeof note.updated === 'number'
	);
}

export function normalizeNote(value: unknown): Note | null {
	if (typeof value !== 'object' || value === null) return null;

	const note = value as Record<string, unknown>;
	const id = readId(note.id);
	if (id === null || typeof note.title !== 'string' || typeof note.body !== 'string') return null;
	if (typeof note.updated !== 'number') return null;

	const progress =
		typeof note.progress === 'number' && Number.isFinite(note.progress)
			? Math.min(100, Math.max(0, note.progress))
			: note.done === true
				? 100
				: 0;

	const tags: string[] = [];
	if (Array.isArray(note.tags)) {
		for (const entry of note.tags) {
			if (typeof entry !== 'string') continue;
			const tag = normalizeTag(entry);
			if (tag && !tags.some((existing) => existing.toLowerCase() === tag.toLowerCase())) {
				tags.push(tag);
			}
		}
	}

	return {
		id,
		uid:
			readUid(note.uid) === SEED_UID || note.title === 'Welcome to KiloKeep'
				? SEED_UID
				: (readUid(note.uid) ?? createNoteUid()),
		kind: note.kind === 'task' ? 'task' : note.kind === 'event' ? 'event' : 'note',
		title: note.title,
		body: note.body,
		updated: note.updated,
		progress,
		due: typeof note.due === 'string' && note.due ? note.due : null,
		until: typeof note.until === 'string' && note.until ? note.until : null,
		color: typeof note.color === 'string' && note.color ? note.color : null,
		tags,
		deletedAt:
			typeof note.deletedAt === 'number' && Number.isFinite(note.deletedAt)
				? Math.max(0, note.deletedAt)
				: 0,
		deletedBy: typeof note.deletedBy === 'string' ? note.deletedBy.slice(0, 80) : ''
	};
}

/**
 * Normalizes a stored list and migrates legacy string ids (such as the old
 * `welcome` seed) to stable numbers without dropping any notes.
 */
export function normalizeNotes(values: unknown[]): Note[] {
	const used = new Set<number>();
	const usedUids = new Set<string>();
	const notes: Note[] = [];
	let fallback = 0;

	for (const value of values) {
		let note = normalizeNote(value);

		if (!note && typeof value === 'object' && value !== null) {
			note = normalizeNote({ ...(value as Record<string, unknown>), id: 0 });
		}

		if (!note) continue;

		while (used.has(note.id)) {
			note = { ...note, id: fallback };
			fallback += 1;
		}

		while (usedUids.has(note.uid)) {
			note = { ...note, uid: createNoteUid() };
		}

		used.add(note.id);
		usedUids.add(note.uid);
		notes.push(note);
	}

	return notes;
}

export function nextNoteId(notes: Note[]): number {
	return notes.reduce((max, note) => Math.max(max, note.id + 1), 0);
}

export function preview(note: Note): string {
	const text = stripMarkdown(note.body);
	if (text) return text;
	return note.kind === 'note' ? 'Empty note' : 'No description';
}

export function countWords(body: string): number {
	const text = body.trim();
	return text ? text.split(/\s+/).length : 0;
}
