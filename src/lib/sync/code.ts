const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const CODE_LENGTH = 40;
const GROUP_SIZE = 4;

function randomBytes(length: number): Uint8Array {
	const bytes = new Uint8Array(length);
	const webCrypto = globalThis.crypto;

	if (webCrypto?.getRandomValues) {
		webCrypto.getRandomValues(bytes);
		return bytes;
	}

	for (let index = 0; index < length; index += 1) {
		bytes[index] = Math.floor(Math.random() * 256);
	}

	return bytes;
}

/** A short, stable id that works even outside a secure context. */
export function randomId(length = 16): string {
	const bytes = randomBytes(length);
	let out = '';

	for (const byte of bytes) {
		out += ALPHABET[byte % ALPHABET.length];
	}

	return out;
}

export function generateSyncCode(): string {
	const bytes = randomBytes(CODE_LENGTH);
	let raw = '';

	for (const byte of bytes) {
		raw += ALPHABET[byte % ALPHABET.length];
	}

	return formatSyncCode(raw);
}

export function normalizeSyncCode(value: string): string {
	return value
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '')
		.slice(0, CODE_LENGTH);
}

export function formatSyncCode(value: string): string {
	const raw = normalizeSyncCode(value);
	const groups: string[] = [];

	for (let index = 0; index < raw.length; index += GROUP_SIZE) {
		groups.push(raw.slice(index, index + GROUP_SIZE));
	}

	return groups.join('-');
}

export function isValidSyncCode(value: string): boolean {
	return normalizeSyncCode(value).length === CODE_LENGTH;
}

/** A deterministic sync-room namespace that never exposes the readable code. */
export async function syncRoomId(code: string): Promise<string> {
	const normalized = normalizeSyncCode(code);
	const input = `kilokeep-room-v1:${normalized}`;
	const subtle = globalThis.crypto?.subtle;

	if (subtle) {
		try {
			const digest = await subtle.digest('SHA-256', new TextEncoder().encode(input));
			const hex = Array.from(new Uint8Array(digest))
				.map((byte) => byte.toString(16).padStart(2, '0'))
				.join('');
			return `room-${hex.slice(0, 40)}`;
		} catch {
			// Fall through to the deterministic non-crypto hash.
		}
	}

	let hash = 2166136261;
	for (let index = 0; index < input.length; index += 1) {
		hash ^= input.charCodeAt(index);
		hash = Math.imul(hash, 16777619);
	}

	return `room-${(hash >>> 0).toString(16).padStart(8, '0')}${normalized.length}`;
}
