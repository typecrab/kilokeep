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

## License

KiloKeep is licensed under the GNU General Public License v3.0 only. See `LICENSE`.
