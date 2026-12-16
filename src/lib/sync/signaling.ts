const LAST_GOOD_KEY = 'kilokeep-sync-signaling';

/**
 * Public y-webrtc signalling servers. `y-webrtc.fly.dev` is the community
 * server run by the Yjs project; it only relays connection handshakes, never
 * vault data, and the room name itself is encrypted with the sync code.
 */
export const SIGNALING_CANDIDATES = ['wss://y-webrtc.fly.dev'];

/** Converts any http(s)/ws(s) input into the ws(s) URL y-webrtc expects. */
export function normalizeSignaling(input: string): string {
	const value = input.trim();
	if (!value) return '';

	const withProtocol = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `wss://${value}`;

	try {
		const url = new URL(withProtocol);

		if (url.protocol === 'http:') url.protocol = 'ws:';
		else if (url.protocol === 'https:') url.protocol = 'wss:';
		else if (!['ws:', 'wss:'].includes(url.protocol)) return '';

		url.hash = '';
		return url.toString().replace(/\/$/, '');
	} catch {
		return '';
	}
}

export function probeSignaling(url: string, timeout = 2500): Promise<boolean> {
	if (typeof WebSocket === 'undefined') return Promise.resolve(false);

	return new Promise((resolve) => {
		let settled = false;
		let socket: WebSocket | null = null;
		let graceTimer: ReturnType<typeof setTimeout> | null = null;

		const finish = (ok: boolean) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			if (graceTimer) clearTimeout(graceTimer);
			try {
				socket?.close();
			} catch {
				// Already closed.
			}
			resolve(ok);
		};

		const timer = setTimeout(() => finish(false), timeout);

		try {
			socket = new WebSocket(normalizeSignaling(url));

			socket.onopen = () => {
				// The server is reachable. Give it a moment to close the socket
				// before trusting it, then treat the connection as usable.
				graceTimer = setTimeout(() => finish(true), 600);
			};
			socket.onmessage = () => finish(true);
			socket.onerror = () => finish(false);
			socket.onclose = () => finish(false);
		} catch {
			finish(false);
		}
	});
}

function readLastGood(): string {
	if (typeof localStorage === 'undefined') return '';

	try {
		return normalizeSignaling(localStorage.getItem(LAST_GOOD_KEY) ?? '');
	} catch {
		return '';
	}
}

function writeLastGood(url: string): void {
	try {
		localStorage.setItem(LAST_GOOD_KEY, url);
	} catch {
		// Automatic selection still works for this session.
	}
}

async function firstOnline(urls: string[]): Promise<string> {
	if (urls.length === 0) return '';

	const checks = await Promise.all(
		urls.map(async (url) => ({ url, online: await probeSignaling(url) }))
	);

	return checks.find((check) => check.online)?.url ?? '';
}

/**
 * Thrown when no signalling server can be reached. Callers show the message
 * instead of saving a server that will not work.
 */
export class SignalingUnavailableError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'SignalingUnavailableError';
	}
}

/**
 * Picks a signalling server and only returns it after it answers. A custom
 * server is validated the same way, so a typo is never saved into settings.
 */
export async function resolveSignaling(input: string): Promise<string> {
	const trimmed = input.trim();
	const custom = normalizeSignaling(trimmed);

	if (trimmed && !custom) {
		throw new SignalingUnavailableError('That signalling server URL is not valid.');
	}

	if (custom) {
		if (!(await probeSignaling(custom))) {
			throw new SignalingUnavailableError(
				'That signalling server did not answer. Check the URL and try again.'
			);
		}
		writeLastGood(custom);
		return custom;
	}

	const cached = readLastGood();
	if (cached && (await probeSignaling(cached))) return cached;

	const known = await firstOnline(SIGNALING_CANDIDATES);
	if (known) {
		writeLastGood(known);
		return known;
	}

	throw new SignalingUnavailableError(
		'No signalling server answered. Check your connection, or enter a server URL under Settings → Sync.'
	);
}
