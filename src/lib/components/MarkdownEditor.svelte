<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
	import { markdown } from '@codemirror/lang-markdown';
	import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language';
	import { openSearchPanel, search, searchKeymap } from '@codemirror/search';
	import { EditorState, StateEffect, StateField, type Range, type Text } from '@codemirror/state';
	import {
		Decoration,
		EditorView,
		ViewPlugin,
		WidgetType,
		drawSelection,
		keymap,
		placeholder as cmPlaceholder,
		type DecorationSet,
		type ViewUpdate
	} from '@codemirror/view';
	import { tags } from '@lezer/highlight';
	import { Table } from '@lezer/markdown';
	import { tooltip } from '../tooltip';
	import type { Note, NoteKind } from '../types';

	type Props = {
		value: string;
		placeholder?: string;
		ariaLabel?: string;
		notes?: Note[];
		onchange: (value: string) => void;
		onOpenLink?: (id: number) => void;
	};

	let {
		value,
		placeholder = '',
		ariaLabel = 'Note body',
		notes = [],
		onchange,
		onOpenLink
	}: Props = $props();

	let host: HTMLDivElement;
	let view: EditorView | undefined;
	let applying = false;
	let lookup = new Map<number, Note>();

	class BulletWidget extends WidgetType {
		eq(other: WidgetType): boolean {
			return other instanceof BulletWidget;
		}

		toDOM(): HTMLElement {
			const dot = document.createElement('span');
			dot.className = 'cm-md-bullet';
			dot.textContent = '•';
			dot.setAttribute('aria-hidden', 'true');
			return dot;
		}
	}

	const tooltipCleanups = new WeakMap<HTMLElement, () => void>();

	/** Attaches the delayed tooltip to a widget-owned element and remembers its teardown. */
	function attachTooltip(element: HTMLElement, label: string): void {
		const action = tooltip(element, label);
		tooltipCleanups.set(element, () => action.destroy());
	}

	function destroyTooltips(root: HTMLElement): void {
		const elements = root.matches('.cm-md-wikilink')
			? [root]
			: Array.from(root.querySelectorAll<HTMLElement>('.cm-md-wikilink'));
		for (const element of elements) {
			tooltipCleanups.get(element)?.();
			tooltipCleanups.delete(element);
		}
	}

	function createWikiLink(
		id: number,
		title: string,
		kind: NoteKind,
		open: (id: number) => void
	): HTMLElement {
		const link = document.createElement('span');
		link.className = 'cm-md-wikilink';
		link.setAttribute('role', 'link');
		link.setAttribute('tabindex', '0');
		attachTooltip(link, `Open ${title}`);
		link.append(kindIcon(kind), document.createTextNode(title));
		link.addEventListener('mousedown', (event) => {
			event.preventDefault();
			event.stopPropagation();
		});
		const run = (event: Event) => {
			event.preventDefault();
			event.stopPropagation();
			open(id);
		};
		link.addEventListener('click', run);
		link.addEventListener('keydown', (event) => {
			if (event.key === 'Enter' || event.key === ' ') run(event);
		});
		return link;
	}

	/** Only remote, embedded, or relative image sources are rendered. */
	function imageSource(raw: string): string | null {
		const src = raw.trim();
		if (!src) return null;

		const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(src)?.[1].toLowerCase();
		if (!scheme) return src;
		if (scheme === 'http' || scheme === 'https' || scheme === 'blob') return src;
		if (scheme === 'data') return /^data:image\//i.test(src) ? src : null;
		return null;
	}

	const SIZE_UNITS = ['px', 'rem', 'em', '%', 'vw', 'vh'];

	type ImageSize = { width: string; height: string };

	/** Normalizes an image size, treating a bare number as pixels. */
	function sizeValue(raw: string): string | null {
		const value = raw.trim();
		if (/^\d*\.?\d+$/.test(value)) return `${value}px`;

		const match = /^(\d*\.?\d+)(px|rem|em|%|vw|vh|vmin|vmax|ch|ex)$/i.exec(value);
		return match ? `${match[1]}${match[2].toLowerCase()}` : null;
	}

	function splitSize(value: string): { amount: string; unit: string } {
		const match = /^(\d*\.?\d+)\s*([a-z%]*)$/i.exec(value.trim());
		if (!match) return { amount: '', unit: 'px' };
		return { amount: match[1], unit: match[2] || 'px' };
	}

	function composeSize(amount: string, unit: string): string {
		const value = amount.trim();
		return /^\d*\.?\d+$/.test(value) ? `${value}${unit}` : '';
	}

	/** Reads the `{width=… height=…}` block that follows an image. */
	function parseImageAttributes(attributes: string): ImageSize {
		const size: ImageSize = { width: '', height: '' };

		for (const part of attributes.replace(/[{}]/g, ' ').split(/\s+/)) {
			const [key, ...rest] = part.split('=');
			if (rest.length === 0) continue;

			const value = sizeValue(rest.join('=').replace(/^["']|["']$/g, ''));
			if (!value) continue;

			if (key === 'width' || key === 'w') size.width = value;
			else if (key === 'height' || key === 'h') size.height = value;
		}

		return size;
	}

	function imageAttributes(size: ImageSize): string {
		const parts = [
			size.width ? `width=${size.width}` : '',
			size.height ? `height=${size.height}` : ''
		].filter(Boolean);

		return parts.length > 0 ? `{${parts.join(' ')}}` : '';
	}

	/** Places an image size on the preview; CSS transitions animate the change. */
	function applyImageSize(wrapper: HTMLElement, image: HTMLImageElement, size: ImageSize): void {
		wrapper.style.width = '';
		image.style.width = '';
		image.style.height = '';
		image.style.maxHeight = '';

		if (size.width) {
			// Percentages resolve against the line, so they belong on the wrapper.
			if (size.width.endsWith('%')) {
				wrapper.style.width = size.width;
				image.style.width = '100%';
			} else {
				image.style.width = size.width;
			}
		}

		if (size.height) {
			image.style.height = size.height;
			image.style.maxHeight = 'none';
		}
	}

	/** Image preview shared by the editor and rendered table cells. */
	function createImage(src: string, alt: string, size?: ImageSize): HTMLElement {
		const wrapper = document.createElement('span');
		wrapper.className = 'cm-md-image';

		const image = document.createElement('img');
		image.src = src;
		image.alt = alt;
		image.loading = 'lazy';
		image.decoding = 'async';
		image.draggable = false;

		applyImageSize(wrapper, image, size ?? { width: '', height: '' });

		const fallback = document.createElement('span');
		fallback.className = 'cm-md-image-fallback';
		fallback.textContent = alt ? `${alt} — image not available` : 'Image not available';
		fallback.hidden = true;

		image.addEventListener('error', () => {
			image.hidden = true;
			fallback.hidden = false;
		});

		wrapper.append(image, fallback);
		return wrapper;
	}

	type ImageAnimation = '' | 'grow' | 'edit';

	/** State shared by a preview's DOM listeners across widget updates. */
	type ImageRuntime = {
		src: string;
		alt: string;
		markdown: string;
		attributes: string;
		size: ImageSize;
		animation: ImageAnimation;
		popover: HTMLElement | null;
		detach: (() => void) | null;
	};

	const imageRuntimes = new WeakMap<HTMLElement, ImageRuntime>();

	function iconSvg(paths: string[]): SVGSVGElement {
		const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
		svg.setAttribute('viewBox', '0 0 24 24');
		svg.setAttribute('width', '12');
		svg.setAttribute('height', '12');
		svg.setAttribute('fill', 'none');
		svg.setAttribute('stroke', 'currentColor');
		svg.setAttribute('stroke-width', '2');
		svg.setAttribute('stroke-linecap', 'round');
		svg.setAttribute('stroke-linejoin', 'round');
		svg.setAttribute('aria-hidden', 'true');

		for (const d of paths) {
			const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
			path.setAttribute('d', d);
			svg.append(path);
		}

		return svg;
	}

	function imageFilename(src: string, alt: string): string {
		const base = (text: string) =>
			text
				.replace(/[\\/:*?"<>|]+/g, ' ')
				.trim()
				.slice(0, 60);
		const name = base(alt) || 'image';

		if (src.startsWith('data:')) {
			const mime = /^data:image\/([a-z0-9.+-]+)/i.exec(src)?.[1]?.toLowerCase() ?? '';
			const ext = mime === 'jpeg' ? 'jpg' : mime.replace(/\+.*$/, '') || 'png';
			return `${name}.${ext}`;
		}

		try {
			const url = new URL(src, window.location.href);
			const file = decodeURIComponent(url.pathname.split('/').pop() ?? '');
			if (file && /\.[a-z0-9]{2,5}$/i.test(file)) return file;
		} catch {
			// Keep the alt-based name.
		}

		return name;
	}

	/** Saves the image under its own name, fetching first so cross-origin links download. */
	async function downloadImage(src: string, alt: string): Promise<void> {
		let href = src;
		let revoke = false;

		try {
			const response = await fetch(src, { credentials: 'omit' });
			if (response.ok) {
				href = URL.createObjectURL(await response.blob());
				revoke = true;
			}
		} catch {
			// Some hosts block cross-origin fetches; fall back to the direct URL.
		}

		const link = document.createElement('a');
		link.href = href;
		link.download = imageFilename(src, alt);
		link.rel = 'noreferrer';
		if (!revoke) link.target = '_blank';
		document.body.append(link);
		link.click();
		link.remove();

		if (revoke) setTimeout(() => URL.revokeObjectURL(href), 1000);
	}

	function sizeField(
		label: string,
		value: string
	): { row: HTMLElement; amount: HTMLInputElement; unit: HTMLSelectElement } {
		const row = document.createElement('label');
		row.className = 'cm-md-size-row';

		const name = document.createElement('span');
		name.className = 'cm-md-size-label';
		name.textContent = label;

		const parsed = splitSize(value);
		const amount = document.createElement('input');
		amount.type = 'text';
		amount.inputMode = 'decimal';
		amount.autocomplete = 'off';
		amount.placeholder = 'auto';
		amount.value = parsed.amount;

		const unit = document.createElement('select');
		for (const option of SIZE_UNITS) {
			const entry = document.createElement('option');
			entry.value = option;
			entry.textContent = option;
			unit.append(entry);
		}
		unit.value = SIZE_UNITS.includes(parsed.unit) ? parsed.unit : 'px';

		row.append(name, amount, unit);
		return { row, amount, unit };
	}

	class ImageWidget extends WidgetType {
		private readonly view: EditorView;
		private readonly src: string;
		private readonly alt: string;
		private readonly size: ImageSize;
		private readonly markdown: string;
		private readonly attributes: string;
		private readonly animation: ImageAnimation;

		constructor(
			view: EditorView,
			src: string,
			alt: string,
			size: ImageSize,
			markdown: string,
			attributes: string,
			animation: ImageAnimation
		) {
			super();
			this.view = view;
			this.src = src;
			this.alt = alt;
			this.size = size;
			this.markdown = markdown;
			this.attributes = attributes;
			this.animation = animation;
		}

		eq(other: WidgetType): boolean {
			return (
				other instanceof ImageWidget &&
				other.src === this.src &&
				other.alt === this.alt &&
				other.markdown === this.markdown &&
				other.attributes === this.attributes &&
				other.animation === this.animation
			);
		}

		/**
		 * Keeps the mounted picture and animates size and state changes instead
		 * of redrawing the image from scratch.
		 */
		updateDOM(dom: HTMLElement): boolean {
			const runtime = imageRuntimes.get(dom);
			const image = dom.querySelector('img');
			if (!runtime || !image) return false;

			const editing = this.animation === 'edit' && runtime.animation === 'edit';
			if (!editing && this.markdown !== runtime.markdown) return false;

			const resized = this.attributes !== runtime.attributes;
			const media = this.src !== runtime.src || this.alt !== runtime.alt;

			runtime.src = this.src;
			runtime.alt = this.alt;
			runtime.markdown = this.markdown;
			runtime.attributes = this.attributes;
			runtime.size = this.size;
			runtime.animation = this.animation;

			if (media) {
				image.hidden = false;
				image.alt = this.alt;
				if (image.getAttribute('src') !== this.src) image.src = this.src;

				const fallback = dom.querySelector<HTMLElement>('.cm-md-image-fallback');
				if (fallback) {
					fallback.hidden = true;
					fallback.textContent = this.alt
						? `${this.alt} — image not available`
						: 'Image not available';
				}
			}

			if (resized) applyImageSize(dom, image, this.size);

			dom.classList.toggle('is-growing', this.animation === 'grow');
			dom.classList.toggle('is-editing', this.animation === 'edit');
			return true;
		}

		toDOM(): HTMLElement {
			const wrapper = createImage(this.src, this.alt, this.size);
			const image = wrapper.querySelector('img');
			if (!image) return wrapper;

			const runtime: ImageRuntime = {
				src: this.src,
				alt: this.alt,
				markdown: this.markdown,
				attributes: this.attributes,
				size: this.size,
				animation: this.animation,
				popover: null,
				detach: null
			};
			imageRuntimes.set(wrapper, runtime);

			wrapper.classList.toggle('is-growing', this.animation === 'grow');
			wrapper.classList.toggle('is-editing', this.animation === 'edit');

			const closePopover = () => {
				runtime.detach?.();
				runtime.detach = null;
				runtime.popover?.remove();
				runtime.popover = null;
			};

			const position = (): number => {
				let pos: number;
				try {
					pos = this.view.posAtDOM(wrapper);
				} catch {
					return -1;
				}
				// The inline edit preview sits after the source text; step back to
				// the start of the `![alt](src){…}` range.
				if (runtime.animation === 'edit') {
					pos -= runtime.markdown.length + runtime.attributes.length;
				}
				return Math.max(0, pos);
			};

			const write = (size: ImageSize) => {
				const start = position();
				if (start < 0) return;

				this.view.dispatch({
					changes: {
						from: start,
						to: start + runtime.markdown.length + runtime.attributes.length,
						insert: runtime.markdown + imageAttributes(size)
					}
				});
			};

			// Clicking the picture reveals its markdown with the caret after `{}`.
			image.addEventListener('mousedown', (event) => {
				if (event.button !== 0) return;
				event.preventDefault();
				event.stopPropagation();

				const start = position();
				if (start < 0) return;

				const end = start + runtime.markdown.length + runtime.attributes.length;
				this.view.dispatch({ selection: { anchor: end } });
				this.view.focus();
			});

			const download = document.createElement('button');
			download.type = 'button';
			download.className = 'cm-md-image-download';
			download.setAttribute('aria-label', 'Download image');
			attachTooltip(download, 'Download image');
			download.append(
				iconSvg(['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'm7 10 5 5 5-5', 'M12 15V3'])
			);
			download.addEventListener('mousedown', (event) => {
				event.preventDefault();
				event.stopPropagation();
			});
			download.addEventListener('click', (event) => {
				event.preventDefault();
				event.stopPropagation();
				void downloadImage(this.src, this.alt);
			});
			wrapper.append(download);

			const handle = document.createElement('button');
			handle.type = 'button';
			handle.className = 'cm-md-image-handle';
			handle.setAttribute('aria-label', 'Resize image');
			attachTooltip(handle, 'Drag to resize · Click for exact size');
			// The iOS-style resize affordance is an arc hugging the corner.
			handle.append(iconSvg(['M21 5v8a8 8 0 0 1-8 8H5']));
			handle.addEventListener('keydown', (event) => {
				if (event.key === 'Enter' || event.key === ' ') {
					event.preventDefault();
					open();
				}
			});
			wrapper.append(handle);

			const hint = document.createElement('span');
			hint.className = 'cm-md-image-hint';
			const shift = document.createElement('span');
			shift.className = 'cm-md-image-shift';
			attachTooltip(shift, 'Shift');
			shift.append(iconSvg(['M9 18v-6H5l7-7 7 7h-4v6H9z']));
			hint.append(
				document.createTextNode('Hold '),
				shift,
				document.createTextNode(' for uniform scale')
			);
			hint.addEventListener('mousedown', (event) => {
				event.preventDefault();
				event.stopPropagation();
			});
			wrapper.append(hint);

			const open = () => {
				if (runtime.popover) return;

				const popover = document.createElement('div');
				popover.className = 'cm-md-image-size';
				popover.setAttribute('role', 'dialog');
				popover.setAttribute('aria-label', 'Image size');

				const width = sizeField('W', runtime.size.width);
				const height = sizeField('H', runtime.size.height);

				const actions = document.createElement('div');
				actions.className = 'cm-md-size-actions';

				const apply = document.createElement('button');
				apply.type = 'button';
				apply.className = 'cm-md-size-apply';
				apply.textContent = 'Set';

				const reset = document.createElement('button');
				reset.type = 'button';
				reset.className = 'cm-md-size-reset';
				reset.textContent = 'Auto';

				actions.append(apply, reset);
				popover.append(width.row, height.row, actions);
				document.body.append(popover);

				apply.addEventListener('click', () => {
					closePopover();
					write({
						width: composeSize(width.amount.value, width.unit.value),
						height: composeSize(height.amount.value, height.unit.value)
					});
				});
				reset.addEventListener('click', () => {
					closePopover();
					write({ width: '', height: '' });
				});
				popover.addEventListener('keydown', (event) => {
					if (event.key === 'Escape') {
						event.preventDefault();
						event.stopPropagation();
						closePopover();
					} else if (event.key === 'Enter') {
						event.preventDefault();
						apply.click();
					}
				});

				const outside = (event: MouseEvent) => {
					if (!popover.contains(event.target as Node)) closePopover();
				};
				const dismiss = () => closePopover();
				window.addEventListener('mousedown', outside, true);
				window.addEventListener('scroll', dismiss, true);
				window.addEventListener('resize', dismiss);

				runtime.detach = () => {
					window.removeEventListener('mousedown', outside, true);
					window.removeEventListener('scroll', dismiss, true);
					window.removeEventListener('resize', dismiss);
				};
				runtime.popover = popover;

				const anchor = handle.getBoundingClientRect();
				const box = popover.getBoundingClientRect();
				const left = Math.min(
					window.innerWidth - box.width - 8,
					Math.max(8, anchor.right - box.width)
				);
				const top =
					anchor.bottom + box.height + 12 < window.innerHeight
						? anchor.bottom + 6
						: anchor.top - box.height - 6;
				popover.style.left = `${left}px`;
				popover.style.top = `${Math.max(8, top)}px`;

				width.amount.focus();
				width.amount.select();
			};

			let drag: {
				pointer: number;
				x: number;
				y: number;
				width: number;
				height: number;
				moved: boolean;
			} | null = null;

			handle.addEventListener('mousedown', (event) => {
				event.preventDefault();
				event.stopPropagation();
			});

			handle.addEventListener('pointerdown', (event) => {
				if (event.button !== 0) return;
				event.preventDefault();
				event.stopPropagation();
				closePopover();

				const rect = image.getBoundingClientRect();
				wrapper.style.width = '';
				image.style.width = `${rect.width}px`;
				image.style.height = `${rect.height}px`;
				image.style.maxHeight = 'none';

				drag = {
					pointer: event.pointerId,
					x: event.clientX,
					y: event.clientY,
					width: rect.width,
					height: rect.height,
					moved: false
				};
				handle.setPointerCapture(event.pointerId);
				wrapper.classList.add('is-resizing');
			});

			handle.addEventListener('pointermove', (event) => {
				if (!drag) return;
				event.preventDefault();

				const dx = event.clientX - drag.x;
				const dy = event.clientY - drag.y;
				if (!drag.moved && Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
				drag.moved = true;

				let width = Math.max(32, drag.width + dx);
				let height = Math.max(32, drag.height + dy);
				if (event.shiftKey) {
					// Uniform scale: follow the dominant axis and keep the ratio.
					const scale = Math.abs(dx) >= Math.abs(dy) ? width / drag.width : height / drag.height;
					width = Math.max(32, drag.width * scale);
					height = Math.max(32, drag.height * scale);
				}

				image.style.width = `${Math.round(width)}px`;
				image.style.height = `${Math.round(height)}px`;
			});

			const end = (event: PointerEvent) => {
				if (!drag) return;

				const moved = drag.moved;
				drag = null;
				wrapper.classList.remove('is-resizing');
				if (handle.hasPointerCapture(event.pointerId)) {
					handle.releasePointerCapture(event.pointerId);
				}

				if (!moved) {
					open();
					return;
				}

				const rect = image.getBoundingClientRect();
				write({ width: `${Math.round(rect.width)}px`, height: `${Math.round(rect.height)}px` });
			};

			handle.addEventListener('pointerup', end);
			handle.addEventListener('pointercancel', (event) => {
				if (!drag) return;
				drag = null;
				wrapper.classList.remove('is-resizing');
				if (handle.hasPointerCapture(event.pointerId)) {
					handle.releasePointerCapture(event.pointerId);
				}
				applyImageSize(wrapper, image, runtime.size);
			});

			return wrapper;
		}

		destroy(dom: HTMLElement): void {
			const runtime = imageRuntimes.get(dom);
			if (runtime) {
				runtime.detach?.();
				runtime.detach = null;
				runtime.popover?.remove();
				runtime.popover = null;
				imageRuntimes.delete(dom);
			}

			for (const element of [
				dom.querySelector<HTMLElement>('.cm-md-image-shift'),
				dom.querySelector<HTMLElement>('.cm-md-image-download'),
				dom.querySelector<HTMLElement>('.cm-md-image-handle')
			]) {
				if (!element) continue;
				tooltipCleanups.get(element)?.();
				tooltipCleanups.delete(element);
			}
		}
	}

	function trailingImageAttributes(doc: Text, to: number): string {
		const after = doc.sliceString(to, Math.min(doc.length, to + 96));
		const block = /^\{\s*([^}\n]*)\}/.exec(after);
		return block && /(?:^|\s)(width|height)\s*=/.test(block[1]) ? block[0] : '';
	}

	/** The `![alt](src){…}` range the selection touches, if any. */
	function touchedImage(state: EditorState): { from: number; to: number } | null {
		let found: { from: number; to: number } | null = null;

		syntaxTree(state).iterate({
			enter: (node) => {
				if (found) return false;
				if (node.name !== 'Image') return;

				const to = node.to + trailingImageAttributes(state.doc, node.to).length;
				if (selectionTouches(state, node.from, to, 0)) {
					found = { from: node.from, to };
					return false;
				}
			}
		});

		return found;
	}

	type ImageGrow = { from: number; to: number };

	/** Remembers an image the caret just left, so its preview grows back in. */
	const imageGrow = StateField.define<ImageGrow | null>({
		create: () => null,
		update(value, tr) {
			let next = value;
			if (next && tr.docChanged) {
				next = {
					from: tr.changes.mapPos(next.from, -1),
					to: tr.changes.mapPos(next.to, 1)
				};
			}

			if (!tr.docChanged && !tr.selection) return next;

			const rawBefore = touchedImage(tr.startState);
			const before = rawBefore
				? { from: tr.changes.mapPos(rawBefore.from, -1), to: tr.changes.mapPos(rawBefore.to, 1) }
				: null;
			const after = touchedImage(tr.state);

			if (after) return null;
			if (before) return { from: before.from, to: before.to };
			return next;
		}
	});

	type Alignment = 'left' | 'center' | 'right' | null;

	/** Splits one GFM table line into cells, honouring escaped pipes. */
	function splitTableRow(line: string): string[] {
		let text = line.trim();
		if (text.startsWith('|')) text = text.slice(1);
		if (text.endsWith('|') && !text.endsWith('\\|')) text = text.slice(0, -1);

		const cells: string[] = [];
		let cell = '';
		for (let index = 0; index < text.length; index += 1) {
			const char = text[index];
			if (char === '\\' && text[index + 1] === '|') {
				cell += '|';
				index += 1;
				continue;
			}
			if (char === '|') {
				cells.push(cell.trim());
				cell = '';
				continue;
			}
			cell += char;
		}
		cells.push(cell.trim());
		return cells;
	}

	function tableAlignment(cell: string): Alignment {
		const value = cell.trim();
		if (!/^:?-+:?$/.test(value)) return null;
		const left = value.startsWith(':');
		const right = value.endsWith(':');
		if (left && right) return 'center';
		if (right) return 'right';
		if (left) return 'left';
		return null;
	}

	/** Renders the inline markdown supported inside table cells as safe DOM nodes. */
	function appendTableCellContent(
		parent: HTMLElement,
		text: string,
		lookup: Map<number, Note>,
		open: (id: number) => void
	): void {
		const pattern =
			/\[\[(\d+)\]\]|`([^`]+)`|\*\*([^*]+)\*\*|__([^_]+)__|~~([^~]+)~~|\*([^*]+)\*|_([^_]+)_|\[([^\]]+)\]\(([^)\s]+)\)|!\[([^\]]*)\]\(([^)\s]+)\)/g;
		let last = 0;

		for (const match of text.matchAll(pattern)) {
			const index = match.index ?? 0;
			if (index > last) parent.append(document.createTextNode(text.slice(last, index)));
			last = index + match[0].length;

			if (match[1] !== undefined) {
				const note = lookup.get(Number(match[1]));
				if (!note) {
					parent.append(document.createTextNode(match[0]));
					continue;
				}
				parent.append(
					createWikiLink(Number(match[1]), note.title || `Untitled ${note.kind}`, note.kind, open)
				);
				continue;
			}

			if (match[2] !== undefined) {
				const code = document.createElement('code');
				code.className = 'cm-md-cell-code';
				code.textContent = match[2];
				parent.append(code);
				continue;
			}

			if (match[3] !== undefined || match[4] !== undefined) {
				const strong = document.createElement('strong');
				appendTableCellContent(strong, match[3] ?? match[4], lookup, open);
				parent.append(strong);
				continue;
			}

			if (match[5] !== undefined) {
				const strike = document.createElement('s');
				strike.textContent = match[5];
				parent.append(strike);
				continue;
			}

			if (match[6] !== undefined || match[7] !== undefined) {
				const emphasis = document.createElement('em');
				appendTableCellContent(emphasis, match[6] ?? match[7], lookup, open);
				parent.append(emphasis);
				continue;
			}

			if (match[10] !== undefined) {
				const src = imageSource(match[11]);
				if (src) parent.append(createImage(src, match[10]));
				else parent.append(document.createTextNode(match[0]));
				continue;
			}

			const url = match[9] ?? '';
			if (!/^(https?:\/\/|mailto:|\/|#)/i.test(url)) {
				parent.append(document.createTextNode(match[8]));
				continue;
			}

			const anchor = document.createElement('a');
			anchor.className = 'cm-md-cell-link';
			anchor.href = url;
			anchor.target = '_blank';
			anchor.rel = 'noreferrer noopener';
			anchor.textContent = match[8];
			anchor.addEventListener('mousedown', (event) => event.stopPropagation());
			parent.append(anchor);
		}

		if (last < text.length) parent.append(document.createTextNode(text.slice(last)));
	}

	class TableWidget extends WidgetType {
		private readonly source: string;
		private readonly lookup: Map<number, Note>;
		private readonly open: (id: number) => void;

		constructor(source: string, lookup: Map<number, Note>, open: (id: number) => void) {
			super();
			this.source = source;
			this.lookup = lookup;
			this.open = open;
		}

		eq(other: WidgetType): boolean {
			return (
				other instanceof TableWidget && other.source === this.source && other.lookup === this.lookup
			);
		}

		private cell(tag: 'th' | 'td', text: string, alignment: Alignment): HTMLElement {
			const cell = document.createElement(tag);
			if (alignment) cell.style.textAlign = alignment;
			appendTableCellContent(cell, text, this.lookup, this.open);
			return cell;
		}

		toDOM(): HTMLElement {
			const wrapper = document.createElement('div');
			wrapper.className = 'cm-md-table-wrap';

			const frame = document.createElement('div');
			frame.className = 'cm-md-table-frame';

			const lines = this.source.split('\n').filter((line) => line.trim() !== '');
			const table = document.createElement('table');
			table.className = 'cm-md-table';
			frame.append(table);
			wrapper.append(frame);

			if (lines.length < 2) return wrapper;

			const header = splitTableRow(lines[0]);
			const alignments = splitTableRow(lines[1]).map(tableAlignment);

			const head = document.createElement('thead');
			const headRow = document.createElement('tr');
			header.forEach((text, index) => {
				headRow.append(this.cell('th', text, alignments[index] ?? null));
			});
			head.append(headRow);
			table.append(head);

			const rows = lines.slice(2);
			if (rows.length > 0) {
				const body = document.createElement('tbody');
				for (const line of rows) {
					const cells = splitTableRow(line);
					const row = document.createElement('tr');
					for (let index = 0; index < header.length; index += 1) {
						row.append(this.cell('td', cells[index] ?? '', alignments[index] ?? null));
					}
					body.append(row);
				}
				table.append(body);
			}

			return wrapper;
		}

		ignoreEvent(): boolean {
			return false;
		}

		destroy(dom: HTMLElement): void {
			destroyTooltips(dom);
		}
	}

	class WikiLinkWidget extends WidgetType {
		private readonly id: number;
		private readonly title: string;
		private readonly kind: NoteKind;
		private readonly open: (id: number) => void;

		constructor(id: number, title: string, kind: NoteKind, open: (id: number) => void) {
			super();
			this.id = id;
			this.title = title;
			this.kind = kind;
			this.open = open;
		}

		eq(other: WidgetType): boolean {
			return (
				other instanceof WikiLinkWidget &&
				other.id === this.id &&
				other.title === this.title &&
				other.kind === this.kind
			);
		}

		toDOM(): HTMLElement {
			return createWikiLink(this.id, this.title, this.kind, this.open);
		}

		ignoreEvent(): boolean {
			return true;
		}

		destroy(dom: HTMLElement): void {
			tooltipCleanups.get(dom)?.();
			tooltipCleanups.delete(dom);
		}
	}

	function kindIcon(kind: NoteKind): SVGSVGElement {
		const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
		svg.setAttribute('viewBox', '0 0 24 24');
		svg.setAttribute('width', '13');
		svg.setAttribute('height', '13');
		svg.setAttribute('fill', 'none');
		svg.setAttribute('stroke', 'currentColor');
		svg.setAttribute('stroke-width', '1.75');
		svg.setAttribute('stroke-linecap', 'round');
		svg.setAttribute('stroke-linejoin', 'round');
		svg.setAttribute('aria-hidden', 'true');

		const add = (tag: 'path' | 'rect', attrs: Record<string, string>) => {
			const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
			for (const [key, entry] of Object.entries(attrs)) node.setAttribute(key, entry);
			svg.append(node);
		};

		if (kind === 'task') {
			add('rect', { x: '3', y: '3', width: '18', height: '18', rx: '2' });
			add('path', { d: 'm9 12 2 2 4-4' });
		} else if (kind === 'event') {
			add('rect', { x: '3', y: '4', width: '18', height: '18', rx: '2' });
			add('path', { d: 'M16 2v4M8 2v4M3 10h18' });
		} else {
			add('path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' });
			add('path', { d: 'M14 2v6h6M8 13h8M8 17h6' });
		}

		return svg;
	}

	function selectionTouches(state: EditorState, from: number, to: number, pad = 1): boolean {
		return state.selection.ranges.some((range) => range.from <= to + pad && range.to >= from - pad);
	}

	function selectionOnLine(state: EditorState, pos: number): boolean {
		const line = state.doc.lineAt(pos);
		return state.selection.ranges.some((range) => range.from <= line.to && range.to >= line.from);
	}

	function lineSpan(doc: Text, from: number, to: number): [number, number] {
		return [doc.lineAt(from).number, doc.lineAt(Math.max(from, to - 1)).number];
	}

	function build(view: EditorView): DecorationSet {
		const ranges: Range<Decoration>[] = [];
		const state = view.state;
		const doc = state.doc;
		const tree = syntaxTree(state);
		const tableRanges: [number, number][] = [];
		const grow = state.field(imageGrow, false) ?? null;

		tree.iterate({
			enter: (node) => {
				const name = node.name;
				const from = node.from;
				const to = node.to;

				if (name === 'Table') {
					// Tables render as block widgets in the table state field. Skip
					// their inline marks so both previews never fight over the text.
					tableRanges.push([from, to]);
					return false;
				}

				if (name === 'Image') {
					// `![alt](src)` renders in place, with an optional trailing
					// `{width=… height=…}` written by the resize handle.
					const markdown = doc.sliceString(from, to);
					const attributes = trailingImageAttributes(doc, to);
					const parsed = /^!\[([^\]]*)\]\(\s*<?(.+?)>?(?:\s+["'][^"']*["'])?\s*\)$/.exec(markdown);
					const src = parsed ? imageSource(parsed[2]) : null;
					const end = to + attributes.length;

					if (parsed && src) {
						const size = parseImageAttributes(attributes);

						if (selectionTouches(state, from, end, 0)) {
							// Editing: the markdown stays visible on its line, with a
							// half-size preview rendered below it. Stored values stay untouched.
							ranges.push(
								Decoration.widget({
									widget: new ImageWidget(view, src, parsed[1], size, markdown, attributes, 'edit'),
									side: 1
								}).range(end)
							);
						} else {
							const growing = grow && grow.from === from && grow.to === end;
							ranges.push(
								Decoration.replace({
									widget: new ImageWidget(
										view,
										src,
										parsed[1],
										size,
										markdown,
										attributes,
										growing ? 'grow' : ''
									)
								}).range(from, end)
							);
						}
					}
					return false;
				}

				if (
					name === 'EmphasisMark' ||
					name === 'CodeMark' ||
					name === 'CodeInfo' ||
					name === 'LinkMark' ||
					name === 'LinkTitle' ||
					name === 'URL'
				) {
					const parent = node.node.parent;
					if (parent && !selectionTouches(state, parent.from, parent.to)) {
						ranges.push(Decoration.replace({}).range(from, to));
					}
					return;
				}

				if (name === 'HeaderMark' || name === 'QuoteMark') {
					if (!selectionOnLine(state, from)) {
						const end = doc.sliceString(to, to + 1) === ' ' ? to + 1 : to;
						ranges.push(Decoration.replace({}).range(from, end));
					}
					return;
				}

				if (name === 'ListMark') {
					const marker = doc.sliceString(from, to);
					if (
						(marker === '-' || marker === '+' || marker === '*') &&
						!selectionOnLine(state, from)
					) {
						ranges.push(Decoration.replace({ widget: new BulletWidget() }).range(from, to));
					}
					return;
				}

				if (name === 'HorizontalRule') {
					const line = doc.lineAt(from);
					if (!selectionOnLine(state, from)) {
						ranges.push(Decoration.line({ class: 'cm-md-hr' }).range(line.from));
						ranges.push(Decoration.replace({}).range(line.from, line.to));
					}
					return;
				}

				if (name === 'InlineCode') {
					ranges.push(Decoration.mark({ class: 'cm-md-inline-code' }).range(from, to));
					return;
				}

				if (name === 'Blockquote') {
					const [start, end] = lineSpan(doc, from, to);
					for (let line = start; line <= end; line += 1) {
						ranges.push(Decoration.line({ class: 'cm-md-quote' }).range(doc.line(line).from));
					}
					return;
				}

				if (name === 'FencedCode' || name === 'CodeBlock') {
					const [start, end] = lineSpan(doc, from, to);
					const blockClass = name === 'FencedCode' ? 'cm-md-codeblock' : 'cm-md-codeblock-indented';
					for (let line = start; line <= end; line += 1) {
						ranges.push(Decoration.line({ class: blockClass }).range(doc.line(line).from));
					}
				}
			}
		});

		const text = doc.toString();
		const linkPattern = /\[\[(\d+)\]\]/g;
		let match: RegExpExecArray | null;

		while ((match = linkPattern.exec(text)) !== null) {
			const from = match.index;
			const to = from + match[0].length;
			const id = Number(match[1]);
			const note = lookup.get(id);
			if (!note || selectionTouches(state, from, to, 0)) continue;
			if (tableRanges.some(([start, end]) => from >= start && to <= end)) continue;

			ranges.push(
				Decoration.replace({
					widget: new WikiLinkWidget(
						id,
						note.title || `Untitled ${note.kind}`,
						note.kind,
						(target) => onOpenLink?.(target)
					)
				}).range(from, to)
			);
		}

		return Decoration.set(ranges, true);
	}

	/** Block decorations are only allowed from state fields, not plugins. */
	function buildTableDecorations(state: EditorState): DecorationSet {
		const ranges: Range<Decoration>[] = [];
		const doc = state.doc;

		syntaxTree(state).iterate({
			enter: (node) => {
				if (node.name !== 'Table') return;
				if (node.node.parent?.name === 'Blockquote') return false;

				const first = doc.lineAt(node.from);
				const last = doc.lineAt(Math.max(node.from, node.to - 1));
				if (!selectionTouches(state, first.from, last.to, 0)) {
					ranges.push(
						Decoration.replace({
							widget: new TableWidget(doc.sliceString(first.from, last.to), lookup, (target) =>
								onOpenLink?.(target)
							),
							block: true
						}).range(first.from, last.to)
					);
				}
				return false;
			}
		});

		return Decoration.set(ranges, true);
	}

	const refreshTables = StateEffect.define<null>();

	const tableBlocks = StateField.define<DecorationSet>({
		create: (state) => buildTableDecorations(state),
		update: (decorations, transaction) => {
			const refreshed = transaction.effects.some((effect) => effect.is(refreshTables));
			const selectionChanged = !transaction.startState.selection.eq(transaction.state.selection);
			if (!transaction.docChanged && !selectionChanged && !refreshed) return decorations;
			return buildTableDecorations(transaction.state);
		},
		provide: (field) => EditorView.decorations.from(field)
	});

	const livePreview = ViewPlugin.fromClass(
		class {
			decorations: DecorationSet;

			constructor(editor: EditorView) {
				this.decorations = build(editor);
			}

			update(update: ViewUpdate) {
				if (update.docChanged || update.selectionSet || update.viewportChanged) {
					this.decorations = build(update.view);
				}
			}
		},
		{ decorations: (instance) => instance.decorations }
	);

	const highlight = HighlightStyle.define([
		{ tag: tags.strong, fontWeight: '650' },
		{ tag: tags.emphasis, fontStyle: 'italic' },
		{ tag: tags.strikethrough, textDecoration: 'line-through' },
		{ tag: tags.monospace, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' },
		{
			tag: tags.link,
			color: 'var(--text)',
			textDecoration: 'underline',
			textDecorationColor: 'var(--line-strong)'
		},
		{ tag: tags.heading1, fontSize: '1.55em', fontWeight: '650', color: 'var(--text)' },
		{ tag: tags.heading2, fontSize: '1.32em', fontWeight: '650', color: 'var(--text)' },
		{ tag: tags.heading3, fontSize: '1.16em', fontWeight: '650', color: 'var(--text)' },
		{ tag: tags.heading4, fontSize: '1.05em', fontWeight: '650', color: 'var(--text)' },
		{ tag: tags.heading5, fontWeight: '650', color: 'var(--text)' },
		{ tag: tags.heading6, fontWeight: '650', color: 'var(--text-muted)' },
		{ tag: tags.quote, color: 'var(--text-muted)' },
		{ tag: tags.contentSeparator, color: 'var(--text-faint)' }
	]);

	const theme = EditorView.theme(
		{
			'&': {
				backgroundColor: 'transparent',
				color: 'var(--text-soft)',
				fontSize: 'calc(15px * var(--reader-scale, 1))'
			},
			'.cm-content': {
				padding: '0 0 8px',
				caretColor: 'var(--text)',
				fontFamily: 'var(--editor-font, inherit)',
				lineHeight: '1.75'
			},
			'.cm-line': {
				padding: '0'
			},
			'&.cm-focused': {
				outline: 'none'
			},
			'.cm-scroller': {
				fontFamily: 'var(--editor-font, inherit)',
				lineHeight: '1.75',
				overflow: 'visible'
			},
			'.cm-cursor, .cm-dropCursor': {
				borderLeftColor: 'var(--text)',
				borderLeftWidth: '1.5px'
			},
			'&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
				backgroundColor: 'var(--selection) !important'
			},
			'.cm-activeLine': {
				backgroundColor: 'transparent'
			},
			'.cm-placeholder': {
				color: 'var(--text-faint)'
			},
			'.cm-panels': {
				backgroundColor: 'transparent',
				color: 'var(--text)'
			},
			'.cm-panels.cm-panels-top': {
				borderBottom: '1px solid var(--line)'
			},
			'.cm-panels.cm-panels-bottom': {
				borderTop: '1px solid var(--line)'
			},
			'.cm-search': {
				display: 'flex',
				flexWrap: 'wrap',
				alignItems: 'center',
				gap: '6px',
				padding: '8px 0 10px',
				fontSize: '12px'
			},
			'.cm-search label': {
				display: 'inline-flex',
				alignItems: 'center',
				gap: '4px',
				color: 'var(--text-muted)',
				fontSize: '11.5px'
			},
			'.cm-search input, .cm-search input[type=checkbox]': {
				height: '28px',
				padding: '0 8px',
				border: '1px solid var(--line)',
				borderRadius: '7px',
				backgroundColor: 'var(--overlay-1)',
				color: 'var(--text)',
				fontSize: '12px'
			},
			'.cm-search input[type=checkbox]': {
				width: '14px',
				height: '14px',
				padding: '0'
			},
			'.cm-search input:focus': {
				outline: 'none',
				borderColor: 'var(--text-muted)'
			},
			'.cm-search button': {
				height: '28px',
				padding: '0 9px',
				border: '1px solid var(--line)',
				borderRadius: '7px',
				backgroundColor: 'transparent',
				color: 'var(--text-soft)',
				fontSize: '11.5px',
				cursor: 'pointer'
			},
			'.cm-search button:hover': {
				backgroundColor: 'var(--overlay-2)',
				borderColor: 'var(--line-strong)',
				color: 'var(--text)'
			},
			'.cm-search button[name=close]': {
				padding: '0 5px',
				border: 'none',
				fontSize: '14px'
			},
			'.cm-searchMatch': {
				backgroundColor: 'var(--selection)',
				borderRadius: '2px'
			},
			'.cm-searchMatch.cm-searchMatch-selected': {
				backgroundColor: 'var(--selection-strong)'
			},
			'.cm-md-inline-code': {
				backgroundColor: 'var(--overlay-2)',
				borderRadius: '4px'
			},
			'.cm-md-bullet': {
				paddingRight: '2px',
				color: 'var(--text-muted)'
			},
			'.cm-md-wikilink': {
				display: 'inline-flex',
				alignItems: 'center',
				gap: '4px',
				padding: '0 4px',
				borderRadius: '4px',
				backgroundColor: 'var(--overlay-1)',
				color: 'var(--text)',
				cursor: 'pointer',
				textDecoration: 'underline',
				textDecorationColor: 'var(--line-strong)',
				textUnderlineOffset: '2px'
			},
			'.cm-md-wikilink:hover': {
				backgroundColor: 'var(--overlay-2)'
			},
			'.cm-md-wikilink svg': {
				flex: 'none',
				color: 'var(--text-muted)'
			},
			'.cm-md-image': {
				position: 'relative',
				display: 'inline-block',
				maxWidth: '100%',
				verticalAlign: 'top',
				padding: '2px 0',
				transition: 'width 160ms ease'
			},
			'.cm-md-image.is-editing': {
				display: 'block',
				width: 'fit-content',
				marginTop: '8px',
				zoom: '0.5',
				transformOrigin: 'left center',
				animation: 'cm-md-image-shrink 140ms ease'
			},
			'.cm-md-image.is-growing': {
				animation: 'cm-md-image-grow 160ms ease'
			},
			'.cm-md-image img': {
				display: 'block',
				maxWidth: '100%',
				maxHeight: '440px',
				border: '1px solid var(--line)',
				borderRadius: '8px',
				transition: 'width 160ms ease, height 160ms ease'
			},
			'.cm-md-image.is-resizing, .cm-md-image.is-resizing img': {
				transition: 'none'
			},
			'.cm-md-image img[hidden], .cm-md-image-fallback[hidden]': {
				display: 'none'
			},
			'.cm-md-image-fallback': {
				display: 'inline-block',
				padding: '6px 10px',
				border: '1px dashed var(--line-strong)',
				borderRadius: '8px',
				color: 'var(--text-faint)',
				fontSize: '12px'
			},
			'.cm-md-image-download': {
				appearance: 'none',
				position: 'absolute',
				top: '6px',
				right: '6px',
				zIndex: '5',
				display: 'grid',
				placeItems: 'center',
				width: '24px',
				height: '24px',
				padding: '0',
				border: '1px solid var(--line)',
				borderRadius: '8px',
				backgroundColor: 'var(--bg)',
				boxShadow: '0 2px 8px rgba(0, 0, 0, 0.22)',
				color: 'var(--text)',
				opacity: '0',
				cursor: 'pointer',
				transition: 'opacity 140ms ease, transform 140ms ease'
			},
			'.cm-md-image-handle': {
				appearance: 'none',
				position: 'absolute',
				right: '-2px',
				bottom: '0',
				zIndex: '5',
				width: '24px',
				height: '24px',
				padding: '0',
				border: '0',
				backgroundColor: 'transparent',
				boxShadow: 'none',
				color: 'var(--text)',
				opacity: '0',
				cursor: 'nwse-resize',
				touchAction: 'none',
				transition: 'opacity 140ms ease'
			},
			'.cm-md-image-download:hover': {
				transform: 'scale(1.06)'
			},
			'.cm-md-image-download:active': {
				transform: 'scale(0.94)'
			},
			'.cm-md-image:hover .cm-md-image-download, .cm-md-image:hover .cm-md-image-handle, .cm-md-image-download:focus-visible, .cm-md-image-handle:focus-visible, .cm-md-image.is-resizing .cm-md-image-handle':
				{
					opacity: '1'
				},
			'.cm-md-image-download svg': {
				width: '12px',
				height: '12px'
			},
			'.cm-md-image-handle svg': {
				width: '24px',
				height: '24px'
			},
			'.cm-md-image.is-editing .cm-md-image-handle, .cm-md-image.is-editing .cm-md-image-download, .cm-md-image.is-editing .cm-md-image-hint':
				{
					opacity: '0',
					pointerEvents: 'none'
				},
			'.cm-md-image-hint': {
				position: 'absolute',
				left: '50%',
				bottom: 'calc(100% + 10px)',
				zIndex: '6',
				display: 'inline-flex',
				alignItems: 'center',
				gap: '5px',
				padding: '5px 11px 5px 8px',
				border: '0.5px solid rgba(255, 255, 255, 0.18)',
				borderRadius: '999px',
				backgroundColor: 'rgba(28, 28, 30, 0.7)',
				backdropFilter: 'saturate(180%) blur(18px)',
				WebkitBackdropFilter: 'saturate(180%) blur(18px)',
				boxShadow: '0 4px 16px rgba(0, 0, 0, 0.26)',
				color: '#fff',
				fontFamily:
					'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif',
				fontSize: '11px',
				fontWeight: '500',
				letterSpacing: '0.005em',
				lineHeight: '1.3',
				whiteSpace: 'nowrap',
				transform: 'translateX(-50%)',
				opacity: '0',
				pointerEvents: 'none',
				transition: 'opacity 120ms ease'
			},
			'.cm-md-image.is-resizing .cm-md-image-hint': {
				opacity: '1'
			},
			'.cm-md-image-shift': {
				display: 'inline-flex',
				alignItems: 'center',
				justifyContent: 'center',
				width: '17px',
				height: '17px',
				border: '0.5px solid rgba(255, 255, 255, 0.26)',
				borderRadius: '5px',
				backgroundColor: 'rgba(255, 255, 255, 0.16)',
				color: '#fff'
			},
			'.cm-md-image-shift svg': {
				width: '11px',
				height: '11px'
			},
			'.cm-md-hr': {
				position: 'relative',
				padding: '0.55em 0'
			},
			'.cm-md-hr::before': {
				position: 'absolute',
				top: '50%',
				right: '0',
				left: '0',
				height: '1px',
				background:
					'linear-gradient(to right, transparent, var(--line-strong) 10%, var(--line-strong) 90%, transparent)',
				content: '""'
			},
			'.cm-md-quote': {
				paddingLeft: '10px',
				borderLeft: '2px solid var(--line-strong)',
				color: 'var(--text-muted)'
			},
			'.cm-md-codeblock, .cm-md-codeblock-indented': {
				padding: '0 12px',
				borderLeft: '2px solid var(--line)',
				backgroundColor: 'var(--overlay-1)',
				fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
				fontSize: '13px',
				lineHeight: '1.6'
			},
			'.cm-md-table-wrap': {
				width: 'fit-content',
				maxWidth: '100%',
				padding: '4px 0 8px',
				fontFamily: 'var(--editor-font, inherit)',
				lineHeight: '1.55'
			},
			'.cm-md-table-frame': {
				maxWidth: '100%',
				overflow: 'auto hidden',
				border: '1px solid var(--line)',
				borderRadius: '8px'
			},
			'.cm-md-table': {
				width: 'auto',
				borderCollapse: 'collapse',
				fontSize: '13.5px'
			},
			'.cm-md-table th, .cm-md-table td': {
				padding: '7px 10px',
				borderBottom: '1px solid var(--line)',
				textAlign: 'left',
				verticalAlign: 'top'
			},
			'.cm-md-table th': {
				borderBottomColor: 'var(--line-strong)',
				backgroundColor: 'var(--overlay-1)',
				color: 'var(--text)',
				fontWeight: '600'
			},
			'.cm-md-table td': {
				color: 'var(--text-soft)'
			},
			'.cm-md-table tbody tr:last-child td': {
				borderBottom: 'none'
			},
			'.cm-md-table thead:last-child th': {
				borderBottom: 'none'
			},
			'.cm-md-table .cm-md-cell-code': {
				padding: '1px 4px',
				borderRadius: '4px',
				backgroundColor: 'var(--overlay-2)',
				fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
				fontSize: '0.9em'
			},
			'.cm-md-table .cm-md-image img': {
				maxHeight: '160px'
			},
			'.cm-md-table .cm-md-cell-link': {
				color: 'var(--text)',
				textDecoration: 'underline',
				textDecorationColor: 'var(--line-strong)'
			}
		},
		{ dark: true }
	);

	const extensions = untrack(() => [
		history(),
		drawSelection(),
		keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap]),
		markdown({ extensions: [Table] }),
		search({ top: true }),
		EditorView.lineWrapping,
		cmPlaceholder(placeholder),
		EditorView.contentAttributes.of({ 'aria-label': ariaLabel, spellcheck: 'false' }),
		EditorView.updateListener.of((update) => {
			if (!update.docChanged || applying) return;
			onchange(update.state.doc.toString());
		}),
		imageGrow,
		syntaxHighlighting(highlight),
		livePreview,
		tableBlocks,
		theme
	]);

	onMount(() => {
		view = new EditorView({
			parent: host,
			state: EditorState.create({ doc: value ?? '', extensions })
		});
	});

	/** Open the in-editor find panel (Ctrl/⌘ + Shift + K). */
	export function find() {
		if (view) openSearchPanel(view);
	}

	$effect(() => {
		lookup = new Map(notes.map((note) => [note.id, { ...note }]));
		if (!view) return;

		// Refresh the live-preview decorations so `[[id]]` titles stay current.
		const { anchor, head } = view.state.selection.main;
		view.dispatch({ selection: { anchor, head }, effects: refreshTables.of(null) });
	});

	$effect(() => {
		if (!view) return;

		const next = value ?? '';
		if (view.state.doc.toString() === next) return;

		applying = true;
		view.dispatch({
			changes: { from: 0, to: view.state.doc.length, insert: next },
			selection: { anchor: next.length }
		});
		applying = false;
	});

	onDestroy(() => {
		view?.destroy();
		view = undefined;
	});
</script>

<div class="markdown-editor" bind:this={host}></div>

<style>
	.markdown-editor {
		position: relative;
		min-height: 320px;
		margin-top: 16px;
	}

	.markdown-editor :global(.cm-editor) {
		min-height: 320px;
	}

	.markdown-editor :global(.cm-scroller) {
		overflow: visible;
		font-family: inherit;
	}

	.markdown-editor :global(.cm-focused) {
		outline: none;
	}

	@keyframes -global-cm-md-image-shrink {
		from {
			transform: scale(2);
		}
		to {
			transform: scale(1);
		}
	}

	@keyframes -global-cm-md-image-grow {
		from {
			transform: scale(0.5);
		}
		to {
			transform: scale(1);
		}
	}

	/* Fixed so the editor's scroll container never clips it. */
	:global(.cm-md-image-size) {
		position: fixed;
		z-index: 90;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 6px;
		width: min(220px, calc(100vw - 16px));
		padding: 8px;
		border: 1px solid var(--line);
		border-radius: 9px;
		background: var(--bg);
		box-shadow: var(--shadow-pop);
		color: var(--text-soft);
		font-family: inherit;
		font-size: 11.5px;
	}

	:global(.cm-md-image-size *),
	:global(.cm-md-image-size) {
		box-sizing: border-box;
	}

	:global(.cm-md-size-row) {
		display: grid;
		grid-template-columns: 14px minmax(0, 1fr) 56px;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}

	:global(.cm-md-size-label) {
		color: var(--text-muted);
		font-size: 11px;
	}

	:global(.cm-md-image-size input),
	:global(.cm-md-image-size select) {
		width: 100%;
		min-width: 0;
		height: 24px;
		border: 1px solid var(--line);
		border-radius: 6px;
		background: var(--overlay-1);
		color: var(--text);
		font: inherit;
		font-size: 11.5px;
		outline: none;
	}

	:global(.cm-md-image-size input) {
		padding: 0 6px;
	}

	:global(.cm-md-image-size select) {
		padding: 0 4px;
		color: var(--text-soft);
		cursor: pointer;
	}

	:global(.cm-md-image-size input:focus),
	:global(.cm-md-image-size select:focus) {
		border-color: var(--text-muted);
	}

	:global(.cm-md-size-actions) {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: 6px;
		min-width: 0;
	}

	:global(.cm-md-size-actions button) {
		width: 100%;
		min-width: 0;
		height: 26px;
		border: 1px solid var(--line);
		border-radius: 6px;
		background: transparent;
		color: var(--text-soft);
		font: inherit;
		font-size: 11.5px;
		cursor: pointer;
	}

	:global(.cm-md-size-actions button:hover) {
		border-color: var(--text-muted);
		color: var(--text);
	}

	:global(.cm-md-size-apply) {
		border-color: var(--line-strong);
		background: var(--overlay-2);
		color: var(--text);
	}
</style>
