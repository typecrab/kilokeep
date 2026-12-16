# KiloKeep

A local-first notes, tasks, and events app built with Svelte 5 and SvelteKit.

## Setup

```sh
bun install
bun run dev
```

Open the local URL printed by Vite. The homepage introduces the app; its Open App buttons go to `/default`, which opens the current vault. To check and build:

```sh
bun run check
bun run lint
bun run build
```

## Data

Notes, tasks, and events live in IndexedDB inside this browser. `.kilokeepvault` backups are plain JSON files you can keep or move to another device.

## Sync

Sync connects two vaults peer-to-peer with [Yjs](https://yjs.dev) and [y-webrtc](https://github.com/yjs/y-webrtc). A public signalling server only introduces the devices to each other; notes never pass through it. KiloKeep probes the public [y-webrtc server](wss://y-webrtc.fly.dev) (and any server you enter) over a real WebSocket before saving it.

Open **Settings → Sync**, set a device name, and leave the signalling-server field blank to pick a reachable server automatically — or paste your own `wss://` URL. KiloKeep generates a random 40-character code and a QR code that opens `/setupsync#code=…&relay=…` on the other device. Enter a display name there and press the next arrow: both vaults merge into one, and exact duplicates are removed.

Every vault is encrypted with AES-256-GCM before it is written to the shared Yjs document, and y-webrtc encrypts the room name and signalling messages too. The key is derived from the vault code with PBKDF2-SHA-256, so a device needs the code to read or join anything. Because WebRTC is peer-to-peer, both devices need to be open at the same time to exchange changes.

The sync button only appears while sync is on. Its popover lists the devices that are online (they will sync) and the devices that are offline (they will not), marks each one as **Latest** or **Older** relative to the merged vault, and can ping a device to measure the round trip.

With **Autosync** on (the default, in Settings → Sync) every change is published as it happens: new items, edits, date changes, deletes, and restores. Turn it off to publish and pull only when you press **Sync now** in the sync menu. A delete travels as a tombstone, so the item disappears on every device. If that item is open when the delete arrives, the reader shows **Item deleted on ⟨device⟩ device.** with a **Restore** button, and restoring returns you to the item. Opening an item that was deleted before it ever reached this device shows **Not found**.

## License

KiloKeep is licensed under the GNU General Public License v3.0 only. See `LICENSE`.
