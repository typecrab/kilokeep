export type NoteKind = 'note' | 'task' | 'event';

export type Note = {
	/** Stable numeric id; never renumbered after a delete. */
	id: number;
	/** Stable sync id shared by every copy of this item across devices. */
	uid: string;
	kind: NoteKind;
	title: string;
	body: string;
	updated: number;
	progress: number;
	/** Start date/time for tasks and events (`YYYY-MM-DD` or `YYYY-MM-DDTHH:mm`). */
	due: string | null;
	/** End date/time for events (`YYYY-MM-DDTHH:mm`). */
	until: string | null;
	/** Event color id, e.g. `sage`. */
	color: string | null;
	/** Plain tags (no `#`), matched by search and autocompletion. */
	tags: string[];
	/** Timestamp of the delete, or 0 while the item is still here. */
	deletedAt: number;
	/** Device name that deleted the item, for the notice on other devices. */
	deletedBy: string;
};

export type VaultData = {
	notes: Note[];
	/** The next unused id, persisted so deleted ids are never reused. */
	nextId: number;
};

export type VaultRecord = {
	id: string;
	data: string;
};

export type ScheduleRange = 'today' | 'week' | 'three-days' | 'month';
