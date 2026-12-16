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
			/\[\[(\d+)\]\]|`([^`]+)`|\*\*([^*]+)\*\*|__([^_]+)__|~~([^~]+)~~|\*([^*]+)\*|_([^_]+)_|\[([^\]]+)\]\(([^)\s]+)\)/g;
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
</style>
