import type { Note } from './types';

/**
 * Fuzzy score for a single field. Direct substrings rank above character
 * subsequences, and consecutive matching characters get a bonus.
 */
export function fuzzyScore(text: string, query: string): number | null {
	const needle = query.trim().toLowerCase();
	if (!needle) return 0;

	const haystack = text.toLowerCase();
	const direct = haystack.indexOf(needle);
	if (direct !== -1) {
		return 1200 - direct + needle.length * 6 + (direct === 0 ? 180 : 0);
	}

	const chars = needle.replace(/\s+/g, '');
	if (!chars) return 0;

	let index = -1;
	let first = -1;
	let streak = 0;
	let score = 0;

	for (const char of chars) {
		const found = haystack.indexOf(char, index + 1);
		if (found === -1) return null;

		if (first === -1) first = found;

		if (found === index + 1) {
			streak += 1;
			score += 10 + streak * 5;
		} else {
			streak = 0;
			score += 4;
			if (found === 0) score += 12;
		}

		index = found;
	}

	const span = index - first + 1;
	return score - (span - chars.length) * 1.5 + (first === 0 ? 28 : 0);
}

/** Best score across a note's title, tags, and body. */
export function noteSearchScore(note: Note, rawQuery: string): number | null {
	const query = rawQuery.trim().toLowerCase();
	if (!query) return 0;

	const tagOnly = query.startsWith('#');
	const needle = tagOnly ? query.slice(1) : query;
	if (!needle) return 0;

	let best: number | null = null;
	const keep = (score: number | null, weight: number) => {
		if (score === null) return;
		const weighted = score * weight;
		best = best === null ? weighted : Math.max(best, weighted);
	};

	for (const tag of note.tags) keep(fuzzyScore(tag, needle), 2.2);

	if (!tagOnly) {
		keep(fuzzyScore(note.title, needle), 3);
		keep(fuzzyScore(note.body, needle), 1);
	}

	return best;
}
