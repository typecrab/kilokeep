import type { Note } from './types';

const HASH_TAG = /(?:^|[\s([{>])#([A-Za-z][A-Za-z0-9_-]*)/g;

/** Pull `#tags` out of a markdown body, ignoring code and link URLs. */
export function extractTags(text: string): string[] {
	const cleaned = text
		.replace(/```[\s\S]*?```/g, ' ')
		.replace(/`[^`\n]*`/g, ' ')
		.replace(/\]\([^)]*\)/g, '] ');

	const tags: string[] = [];
	for (const match of cleaned.matchAll(HASH_TAG)) {
		const tag = match[1];
		if (!tags.some((existing) => existing.toLowerCase() === tag.toLowerCase())) tags.push(tag);
	}

	return tags;
}

export function collectTags(notes: Note[]): string[] {
	const seen = new Map<string, string>();

	const add = (tag: string) => {
		const key = tag.toLowerCase();
		if (!seen.has(key)) seen.set(key, tag);
	};

	for (const note of notes) {
		for (const tag of note.tags) add(tag);
		// Keep `#hashtags` working for older notes.
		for (const tag of extractTags(note.body)) add(tag);
	}

	return [...seen.values()].sort((first, second) =>
		first.localeCompare(second, undefined, { sensitivity: 'base' })
	);
}

/** Trim a raw tag into a plain tag (no `#`, no spaces or commas). */
export function normalizeTag(value: string): string {
	return value
		.trim()
		.replace(/^#+/, '')
		.replace(/[\s,]+/g, '')
		.slice(0, 32);
}

/**
 * Parse a free-form tag field into tags. Commas and whitespace separate tags,
 * while `/` stays inside a tag (`Bro/Help/me` is a single tag).
 */
export function parseTags(value: string): string[] {
	const tags: string[] = [];

	for (const piece of value.split(/[\s,]+/)) {
		const tag = normalizeTag(piece);
		if (!tag) continue;
		if (tags.some((existing) => existing.toLowerCase() === tag.toLowerCase())) continue;
		tags.push(tag);
	}

	return tags;
}

/** Render tags for the inline editor: `alpha, beta, gamma`. */
export function tagsToText(tags: string[]): string {
	return tags.join(', ');
}

/** Append a tag unless it is empty or already present (case-insensitive). */
export function addTag(tags: string[], value: string): string[] {
	const tag = normalizeTag(value);
	if (!tag) return tags;
	if (tags.some((entry) => entry.toLowerCase() === tag.toLowerCase())) return tags;
	return [...tags, tag];
}

export type TagHint = {
	/** The ghost remainder, e.g. "ool" for "sch" → "school". */
	completion: string;
	/** The full tag that Tab completes to. */
	full: string;
};

/** Match the token being typed against known tags. */
export function getTagHint(query: string, tags: string[]): TagHint | null {
	const match = /(?:^|\s)(#?)([A-Za-z][A-Za-z0-9_-]*)$/.exec(query);
	if (!match) return null;

	const prefix = match[2];
	const candidates = tags
		.filter(
			(tag) => tag.length > prefix.length && tag.toLowerCase().startsWith(prefix.toLowerCase())
		)
		.sort((first, second) => first.length - second.length || first.localeCompare(second));

	if (candidates.length === 0) return null;

	const tag = candidates[0];
	return {
		completion: tag.slice(prefix.length),
		full: (match[1] ? '#' : '') + tag
	};
}
