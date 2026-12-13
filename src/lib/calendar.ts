import { colorValue } from './colors';
import { dueAt } from './dates';
import type { Note } from './types';

export type CalendarView = 'schedule' | 'day' | 'three-days' | 'week' | 'month' | 'year';

export const CALENDAR_VIEWS: { id: CalendarView; label: string }[] = [
	{ id: 'schedule', label: 'Schedule' },
	{ id: 'day', label: 'Day' },
	{ id: 'three-days', label: '3-Days' },
	{ id: 'week', label: 'Weeks' },
	{ id: 'month', label: 'Months' },
	{ id: 'year', label: 'Years' }
];

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEKDAY_INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function pad(value: number): string {
	return String(value).padStart(2, '0');
}

/** Local `YYYY-MM-DD` key for a date. */
export function dayKey(date: Date): string {
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Midnight on the local day encoded by a `YYYY-MM-DD` key. */
export function fromDayKey(value: string): Date {
	const [year, month, day] = value.slice(0, 10).split('-').map(Number);
	return new Date(year, month - 1, day);
}

export function todayKey(): string {
	return dayKey(new Date());
}

export function addDays(date: Date, amount: number): Date {
	return new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount);
}

export function addMonths(date: Date, amount: number): Date {
	return new Date(date.getFullYear(), date.getMonth() + amount, date.getDate());
}

export function addYears(date: Date, amount: number): Date {
	return new Date(date.getFullYear() + amount, date.getMonth(), date.getDate());
}

/** First day of the week containing the given date. `weekStart` is 0 (Sunday) or 1 (Monday). */
export function startOfWeek(date: Date, weekStart = 0): Date {
	const offset = (date.getDay() - weekStart + 7) % 7;
	return addDays(date, -offset);
}

/** 42 cells covering the month of `date`, honouring the chosen week start. */
export function monthCells(date: Date, weekStart = 0): Date[] {
	const first = new Date(date.getFullYear(), date.getMonth(), 1);
	const offset = (first.getDay() - weekStart + 7) % 7;
	const start = addDays(first, -offset);
	return Array.from({ length: 42 }, (_, index) => addDays(start, index));
}

/** Weekday names rotated so the chosen first day leads. */
export function weekdayNames(style: 'long' | 'initial', weekStart = 0): string[] {
	const names = style === 'long' ? WEEKDAYS : WEEKDAY_INITIALS;
	return [...names.slice(weekStart), ...names.slice(0, weekStart)];
}

export function monthTitle(date: Date): string {
	return date.toLocaleDateString([], { month: 'long', year: 'numeric' });
}

export function longDate(date: Date): string {
	return date.toLocaleDateString([], {
		weekday: 'long',
		month: 'long',
		day: 'numeric',
		year: 'numeric'
	});
}

export function mediumDate(date: Date): string {
	return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function rangeTitle(start: Date, days: number): string {
	const end = addDays(start, days - 1);
	if (start.getMonth() === end.getMonth()) {
		return `${mediumDate(start)} – ${end.getDate()}, ${end.getFullYear()}`;
	}
	return `${mediumDate(start)} – ${mediumDate(end)}, ${end.getFullYear()}`;
}

/** Anything with a due date can sit on the calendar. Notes cannot. */
export function noteDay(note: Note): string | null {
	return note.due ? note.due.slice(0, 10) : null;
}

function allDay(note: Note): boolean {
	return !note.due?.includes('T');
}

function byTime(first: Note, second: Note): number {
	const firstAll = allDay(first);
	const secondAll = allDay(second);
	if (firstAll !== secondAll) return firstAll ? -1 : 1;

	return (
		dueAt(first.due as string).getTime() - dueAt(second.due as string).getTime() ||
		first.title.localeCompare(second.title)
	);
}

/** Tasks and events with a due date, earliest first (all-day items lead each day). */
export function calendarNotes(notes: Note[]): Note[] {
	return notes
		.filter((note) => note.kind !== 'note' && !!note.due)
		.slice()
		.sort(byTime);
}

/** Group sorted notes into a day → notes map, preserving chronological order. */
export function groupNotesByDay(notes: Note[]): Map<string, Note[]> {
	const days = new Map<string, Note[]>();

	for (const note of notes) {
		const key = noteDay(note);
		if (!key) continue;
		const bucket = days.get(key);
		if (bucket) bucket.push(note);
		else days.set(key, [note]);
	}

	return days;
}

/** White for tasks, the event's muted color for events, and monochrome by default. */
export function noteDot(note: Note): string {
	if (note.kind === 'task') return 'var(--text)';
	return note.color ? colorValue(note.color) : 'var(--text-muted)';
}

/** Compact time label for a calendar row. */
export function noteTime(note: Note): string {
	if (!note.due || !note.due.includes('T')) return 'All day';

	const start = note.due.slice(11, 16);
	if (
		note.kind === 'event' &&
		note.until?.includes('T') &&
		note.until.slice(0, 10) === note.due.slice(0, 10)
	) {
		return `${start} – ${note.until.slice(11, 16)}`;
	}

	return start;
}

export function noteTitle(note: Note): string {
	return note.title || `Untitled ${note.kind}`;
}
