export type EventColor = {
	id: string;
	label: string;
	value: string;
};

/** A muted palette that still reads as monochrome-friendly. */
export const EVENT_COLORS: EventColor[] = [
	{ id: 'sage', label: 'Sage', value: '#7f9d88' },
	{ id: 'sky', label: 'Sky', value: '#7e94aa' },
	{ id: 'sand', label: 'Sand', value: '#b3a077' },
	{ id: 'rose', label: 'Rose', value: '#b18383' },
	{ id: 'violet', label: 'Violet', value: '#9387b3' }
];

export function eventColor(color: string | null): EventColor | null {
	if (!color) return null;
	return EVENT_COLORS.find((entry) => entry.id === color) ?? null;
}

export function colorValue(color: string | null): string {
	return eventColor(color)?.value ?? 'var(--text-muted)';
}
