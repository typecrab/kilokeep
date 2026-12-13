# Contributing

## Development

Requirements:

- Node.js 22.17 or newer
- Bun 1.4.5 or newer

Install and start:

```sh
bun install
bun run dev
```

Before submitting a change:

```sh
bun run format
bun run check
bun run lint
bun run build
```

## Project conventions

- Keep Svelte components in runes mode.
- Preserve the existing monochrome interface unless a feature explicitly changes it.
- Use tab indentation and the Prettier configuration in package.json.
- Keep note data local by default; do not add uploads or analytics without a separate decision.
- Do not add network uploads or analytics without a separate design decision.
