export function dueAt(due: string): Date {
	const [datePart, timePart = ''] = due.split('T');
	const [year, month, day] = datePart.split('-').map(Number);
	const [hour, minute] = timePart ? timePart.split(':').map(Number) : [23, 59];

	return new Date(year, month - 1, day, hour, minute, 0, 0);
}

export function formatWhen(timestamp: number): string {
	const elapsed = Date.now() - timestamp;

	if (elapsed < 60_000) return 'Just now';
	if (elapsed < 3_600_000) return `${Math.max(1, Math.floor(elapsed / 60_000))}m ago`;
	if (elapsed < 86_400_000) return `${Math.floor(elapsed / 3_600_000)}h ago`;
	if (elapsed < 2 * 86_400_000) return 'Yesterday';

	return new Date(timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatDue(due: string): string {
	const [, timePart = ''] = due.split('T');
	const target = dueAt(due);
	const now = new Date();
	const startOfDay = (date: Date) =>
		new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
	const days = Math.round((startOfDay(target) - startOfDay(now)) / 86_400_000);

	let label: string;
	if (days === 0) label = 'Today';
	else if (days === 1) label = 'Tomorrow';
	else if (days === -1) label = 'Yesterday';
	else {
		label = target.toLocaleDateString([], {
			month: 'short',
			day: 'numeric',
			...(target.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {})
		});
	}

	return timePart ? `${label} ${timePart}` : label;
}

/** Local `YYYY-MM-DDTHH:mm` string, suitable for date/time inputs. */
export function toLocalInput(date: Date): string {
	const pad = (value: number) => String(value).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
		date.getHours()
	)}:${pad(date.getMinutes())}`;
}

/** A neat next-hour slot for a brand-new event. */
export function defaultEventPeriod(): { start: string; end: string } {
	const start = new Date();
	start.setSeconds(0, 0);
	start.setMinutes(0);
	start.setHours(start.getHours() + 1);

	const end = new Date(start.getTime() + 3_600_000);
	return { start: toLocalInput(start), end: toLocalInput(end) };
}

/** Turn a task due value into a one-hour event period. */
export function eventPeriodFromDue(due: string): { start: string; end: string } {
	const date = due.slice(0, 10);
	const time = due.includes('T') ? due.slice(11, 16) : '09:00';
	const [hours, minutes] = time.split(':').map(Number);
	const end = new Date(`${date}T00:00:00`);
	end.setHours(hours + 1, minutes, 0, 0);

	return { start: `${date}T${time}`, end: toLocalInput(end) };
}

export function formatPeriod(start: string, end: string | null): string {
	if (!end) return formatDue(start);

	const sameDay = start.slice(0, 10) === end.slice(0, 10);
	const startLabel = formatDue(start);

	if (sameDay && end.includes('T')) return `${startLabel} – ${end.slice(11, 16)}`;
	return `${startLabel} – ${formatDue(end)}`;
}
