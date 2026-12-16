import { normalizeSyncCode } from './code';

const SALT = 'kilokeep-sync-v1';
const ITERATIONS = 150_000;

type EncryptedPayload = {
	v: 1;
	iv: string;
	data: string;
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();

let cache: { code: string; key: CryptoKey } | null = null;

function bytesToBase64(bytes: Uint8Array): string {
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
	const binary = atob(value);
	const buffer = new ArrayBuffer(binary.length);
	const bytes = new Uint8Array(buffer);
	for (let index = 0; index < binary.length; index += 1) {
		bytes[index] = binary.charCodeAt(index);
	}
	return bytes;
}

async function deriveKey(code: string): Promise<CryptoKey> {
	const normalized = normalizeSyncCode(code);

	if (cache?.code === normalized) return cache.key;

	const subtle = globalThis.crypto?.subtle;
	if (!subtle) throw new Error('This browser cannot encrypt sync data.');

	const material = await subtle.importKey('raw', encoder.encode(normalized), 'PBKDF2', false, [
		'deriveKey'
	]);

	const key = await subtle.deriveKey(
		{
			name: 'PBKDF2',
			salt: encoder.encode(SALT),
			iterations: ITERATIONS,
			hash: 'SHA-256'
		},
		material,
		{ name: 'AES-GCM', length: 256 },
		false,
		['encrypt', 'decrypt']
	);

	cache = { code: normalized, key };
	return key;
}

export async function encryptSyncPayload(code: string, value: unknown): Promise<string> {
	const subtle = globalThis.crypto?.subtle;
	if (!subtle) throw new Error('This browser cannot encrypt sync data.');

	const key = await deriveKey(code);
	const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
	const encrypted = await subtle.encrypt(
		{ name: 'AES-GCM', iv },
		key,
		encoder.encode(JSON.stringify(value))
	);

	const payload: EncryptedPayload = {
		v: 1,
		iv: bytesToBase64(iv),
		data: bytesToBase64(new Uint8Array(encrypted))
	};

	return JSON.stringify(payload);
}

export async function decryptSyncPayload(code: string, raw: string): Promise<unknown> {
	const subtle = globalThis.crypto?.subtle;
	if (!subtle) throw new Error('This browser cannot decrypt sync data.');

	const parsed = JSON.parse(raw) as Partial<EncryptedPayload>;
	if (parsed.v !== 1 || typeof parsed.iv !== 'string' || typeof parsed.data !== 'string') {
		throw new Error('Bad sync payload.');
	}

	const key = await deriveKey(code);
	const decrypted = await subtle.decrypt(
		{ name: 'AES-GCM', iv: base64ToBytes(parsed.iv) },
		key,
		base64ToBytes(parsed.data)
	);

	return JSON.parse(decoder.decode(decrypted));
}
