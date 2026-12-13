const SHOW_DELAY = 500;
const HIDE_DURATION = 140;
const GAP = 8;
const EDGE = 8;
const TOOLTIP_ID = 'kk-tooltip';

let node: HTMLDivElement | null = null;
let active: HTMLElement | null = null;
let pending: HTMLElement | null = null;
let showTimer: ReturnType<typeof setTimeout> | null = null;
let hideTimer: ReturnType<typeof setTimeout> | null = null;
let previousDescribedBy: string | null = null;
let listening = false;

function ensureNode(): HTMLDivElement {
	if (node) return node;

	node = document.createElement('div');
	node.id = TOOLTIP_ID;
	node.className = 'kk-tooltip';
	node.dataset.state = 'closed';
	node.setAttribute('role', 'tooltip');
	node.hidden = true;
	document.body.append(node);
	return node;
}

function normalize(text: string | null | undefined): string {
	return (text ?? '').trim();
}

function clearShowTimer(): void {
	if (showTimer) clearTimeout(showTimer);
	showTimer = null;
	pending = null;
}

function clearHideTimer(): void {
	if (hideTimer) clearTimeout(hideTimer);
	hideTimer = null;
}

function restoreDescription(target: HTMLElement): void {
	if (previousDescribedBy === null) target.removeAttribute('aria-describedby');
	else target.setAttribute('aria-describedby', previousDescribedBy);
	previousDescribedBy = null;
}

function place(target: HTMLElement): void {
	const tip = ensureNode();
	tip.hidden = false;
	tip.dataset.state = 'closed';

	const rect = target.getBoundingClientRect();
	const width = tip.offsetWidth;
	const height = tip.offsetHeight;
	const maxLeft = Math.max(EDGE, window.innerWidth - width - EDGE);
	const left = Math.min(Math.max(EDGE, rect.left + rect.width / 2 - width / 2), maxLeft);
	let top = rect.top - height - GAP;
	const below = top < EDGE;
	if (below) top = rect.bottom + GAP;
	top = Math.min(Math.max(EDGE, top), Math.max(EDGE, window.innerHeight - height - EDGE));

	tip.classList.toggle('is-below', below);
	tip.style.left = `${Math.round(left)}px`;
	tip.style.top = `${Math.round(top)}px`;

	requestAnimationFrame(() => {
		if (active === target) tip.dataset.state = 'open';
	});
}

function hideNow(): void {
	clearShowTimer();
	clearHideTimer();

	const target = active;
	active = null;

	if (target) restoreDescription(target);

	if (node) {
		node.dataset.state = 'closed';
		node.hidden = true;
	}
}

function hide(): void {
	const target = active;
	if (!target || !node) return;

	active = null;
	node.dataset.state = 'closed';
	restoreDescription(target);

	clearHideTimer();
	hideTimer = setTimeout(() => {
		hideTimer = null;
		if (!active && node) node.hidden = true;
	}, HIDE_DURATION);
}

function show(target: HTMLElement, label: string): void {
	hideNow();

	const tip = ensureNode();
	active = target;
	previousDescribedBy = target.getAttribute('aria-describedby');
	target.setAttribute('aria-describedby', TOOLTIP_ID);
	tip.textContent = label;
	place(target);
}

function schedule(target: HTMLElement, label: string): void {
	if (!label || active === target) return;
	if (pending === target && showTimer) return;

	clearShowTimer();
	clearHideTimer();
	pending = target;
	showTimer = setTimeout(() => {
		showTimer = null;
		pending = null;
		if (target.isConnected) show(target, label);
	}, SHOW_DELAY);
}

function cancel(target: HTMLElement): void {
	if (pending !== target) return;
	clearShowTimer();
}

function onViewportChange(): void {
	if (active) hideNow();
	clearShowTimer();
}

function onKeydown(event: KeyboardEvent): void {
	if (event.key !== 'Escape') return;
	if (active) hideNow();
	clearShowTimer();
}

function listen(): void {
	if (listening || typeof window === 'undefined') return;

	listening = true;
	window.addEventListener('scroll', onViewportChange, { capture: true, passive: true });
	window.addEventListener('resize', onViewportChange, { passive: true });
	window.addEventListener('keydown', onKeydown, true);
}

/**
 * Shows a tooltip after a 500ms hover or focus delay. The tooltip is a single
 * fixed-position node so it can escape overflow containers, and its open and
 * close states are animated with CSS.
 */
export function tooltip(node: HTMLElement, text: string | null | undefined = '') {
	let label = normalize(text);

	const enter = (event: PointerEvent) => {
		if (event.pointerType === 'touch') return;
		listen();
		schedule(node, label);
	};

	const leave = () => {
		cancel(node);
		if (active === node) hide();
	};

	const focus = () => {
		listen();
		schedule(node, label);
	};

	const blur = () => {
		cancel(node);
		if (active === node) hide();
	};

	const press = () => {
		cancel(node);
		if (active === node) hideNow();
	};

	node.addEventListener('pointerenter', enter);
	node.addEventListener('pointerleave', leave);
	node.addEventListener('focus', focus);
	node.addEventListener('blur', blur);
	node.addEventListener('pointerdown', press);

	return {
		update(next: string | null | undefined) {
			label = normalize(next);
			if (!label) {
				cancel(node);
				if (active === node) hideNow();
				return;
			}

			if (active === node) {
				ensureNode().textContent = label;
				place(node);
			}
		},

		destroy() {
			node.removeEventListener('pointerenter', enter);
			node.removeEventListener('pointerleave', leave);
			node.removeEventListener('focus', focus);
			node.removeEventListener('blur', blur);
			node.removeEventListener('pointerdown', press);
			cancel(node);
			if (active === node) hideNow();
		}
	};
}
