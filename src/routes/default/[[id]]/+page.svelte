<script lang="ts">
	import { onMount, tick } from 'svelte';
	import Activity from '@lucide/svelte/icons/activity';
	import Bell from '@lucide/svelte/icons/bell';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import Calendar from '@lucide/svelte/icons/calendar';
	import CalendarClock from '@lucide/svelte/icons/calendar-clock';
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import CalendarRange from '@lucide/svelte/icons/calendar-range';
	import Check from '@lucide/svelte/icons/check';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import FileText from '@lucide/svelte/icons/file-text';
	import Filter from '@lucide/svelte/icons/filter';
	import Info from '@lucide/svelte/icons/info';
	import Keyboard from '@lucide/svelte/icons/keyboard';
	import Maximize2 from '@lucide/svelte/icons/maximize-2';
	import Minimize2 from '@lucide/svelte/icons/minimize-2';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Plus from '@lucide/svelte/icons/plus';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Search from '@lucide/svelte/icons/search';
	import Settings from '@lucide/svelte/icons/settings';
	import SquareCheckBig from '@lucide/svelte/icons/square-check-big';
	import Sun from '@lucide/svelte/icons/sun';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import Type from '@lucide/svelte/icons/type';
	import Wifi from '@lucide/svelte/icons/wifi';
	import WifiOff from '@lucide/svelte/icons/wifi-off';
	import X from '@lucide/svelte/icons/x';
	import { flip } from 'svelte/animate';
	import { prefersReducedMotion } from 'svelte/motion';
	import { fade, fly, slide } from 'svelte/transition';
	import logo from '#lib/assets/logo-dark.svg';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import CalendarPanel from '#lib/components/CalendarPanel.svelte';
	import DetailsDialog from '#lib/components/DetailsDialog.svelte';
	import Keycap from '#lib/components/Keycap.svelte';
	import MarkdownEditor from '#lib/components/MarkdownEditor.svelte';
	import ProgressCheck from '#lib/components/ProgressCheck.svelte';
	import SettingsDialog from '#lib/components/SettingsDialog.svelte';
	import ShortcutsDialog from '#lib/components/ShortcutsDialog.svelte';
	import { calendarNotes, todayKey } from '#lib/calendar';
	import { DEFAULT_SETTINGS_SECTION, isSettingsSection } from '#lib/settings-sections';
	import type { SettingsSection } from '#lib/settings-sections';
	import type { CalendarView } from '#lib/calendar';
	import { EVENT_COLORS, colorValue } from '#lib/colors';
	import {
		defaultEventPeriod,
		dueAt,
		eventPeriodFromDue,
		formatDue,
		formatPeriod,
		formatWhen
	} from '#lib/dates';
	import { db, VAULT_ID, openDatabase } from '#lib/db';
	import { countWords, createNoteUid, nextNoteId, preview, seedNotes } from '#lib/notes';
	import {
		initPreferences,
		preferences,
		READER_SCALE_MAX,
		READER_SCALE_MIN,
		READER_SCALE_STEP,
		setReaderScale
	} from '#lib/preferences.svelte';
	import Slider from '#lib/components/Slider.svelte';
	import { noteSearchScore } from '#lib/search';
	import { collectTags, getTagHint, parseTags, tagsToText } from '#lib/tags';
	import { tooltip } from '#lib/tooltip';
	import type { Note, NoteKind, ScheduleRange } from '#lib/types';
	import type { VaultData } from '#lib/types';
	import {
		initSync,
		pingDevice,
		publishLocalVault,
		syncNow,
		syncState
	} from '#lib/sync-store.svelte';
	import {
		VAULT_FILE_EXTENSION,
		deserializeVault,
		deserializeVaultFile,
		serializeVault,
		serializeVaultFile
	} from '#lib/vault';

	let notes = $state<Note[]>([]);
	let nextId = $state(0);
	let openId = $state<number | null>(null);
	let missingId = $state<number | null>(null);
	let openMenu = $state<'notes' | 'plus' | 'filter' | 'schedule' | 'sync' | null>(null);
	let pings = $state<Record<string, { state: 'idle' | 'pinging' | 'ok' | 'fail'; ms?: number }>>(
		{}
	);
	let rowMenuId = $state<number | null>(null);
	let scheduleRange = $state<ScheduleRange>('week');
	let progressValue = $state(0);
	let progressHolding = $state(false);
	let progressDrag = $state<{
		id: number;
		startY: number;
		startValue: number;
		moved: boolean;
		left: number;
		top: number;
	} | null>(null);
	let progressTimer: ReturnType<typeof setTimeout> | null = null;
	let sidebarHidden = $state(false);
	let listWidth = $state(25);
	let resizing = $state(false);
	let resizeState: { startX: number; startWidth: number; moved: boolean } | null = null;
	let shellEl: HTMLDivElement | undefined = $state();
	let showTasks = $state(true);
	let showNotes = $state(true);
	let showEvents = $state(true);
	let ready = $state(false);
	let query = $state('');
	let searching = $state(false);
	let scrollTop = $state(0);
	let titleInput: HTMLInputElement | undefined = $state();
	let searchInput: HTMLInputElement | undefined = $state();
	let scrollPane: HTMLDivElement | undefined = $state();
	let saveChain: Promise<void> = Promise.resolve();

	let settingsOpen = $state(false);
	let settingsSection = $state<SettingsSection>('appearance');
	let shortcutsOpen = $state(false);
	let calendarOpen = $state(false);
	let calendarView = $state<CalendarView>('month');
	let calendarAnchor = $state(todayKey());
	let rowMenuStep = $state<'main' | 'convert'>('main');
	let readerMenuOpen = $state(false);
	let readerMenuStep = $state<'main' | 'convert'>('main');
	let pendingConvert = $state<{ id: number; kind: NoteKind } | null>(null);
	let detailsId = $state<number | null>(null);

	const activeNotes = $derived(notes.filter((note) => !note.deletedAt));
	const openNote = $derived(notes.find((note) => note.id === openId) ?? null);
	const detailsNote = $derived(
		detailsId === null ? null : (notes.find((note) => note.id === detailsId) ?? null)
	);
	const panelOpen = $derived(!!openNote || calendarOpen || missingId !== null);
	const calendarCount = $derived(calendarNotes(activeNotes).length);
	const pendingNote = $derived(
		pendingConvert ? (notes.find((note) => note.id === pendingConvert?.id) ?? null) : null
	);
	const pendingLosses = $derived(
		pendingNote && pendingConvert ? conversionLosses(pendingNote, pendingConvert.kind) : []
	);
	const wordCount = $derived(countWords(openNote?.body ?? ''));
	const readerTags = $derived(openNote?.tags ?? []);
	const knownTags = $derived(collectTags(activeNotes));
	const tagHint = $derived(searching ? getTagHint(query, knownTags) : null);
	let searchGhostLeft = $state(0);
	let searchMirror: HTMLSpanElement | undefined = $state();
	let tagEditing = $state(false);
	let tagDraft = $state('');
	let tagInput: HTMLInputElement | undefined = $state();
	let editorRef = $state<{ find: () => void } | undefined>();

	$effect(() => {
		// Leaving the reader should always close the little tag editor.
		void openId;
		tagEditing = false;
		tagDraft = '';
	});

	$effect(() => {
		void query;
		void tick().then(() => {
			if (!searchMirror || !searchInput) return;
			searchGhostLeft = searchInput.offsetLeft + searchMirror.offsetWidth;
		});
	});
	const titleScale = $derived(Math.max(0.72, 1 - scrollTop / 160));
	const onlineDevices = $derived(syncState.devices.filter((device) => device.online));
	const offlineDevices = $derived(syncState.devices.filter((device) => !device.online));

	async function pingRow(id: string): Promise<void> {
		if (pings[id]?.state === 'pinging') return;

		pings = { ...pings, [id]: { state: 'pinging' } };
		const milliseconds = await pingDevice(id);
		pings = {
			...pings,
			[id]: milliseconds === null ? { state: 'fail' } : { state: 'ok', ms: milliseconds }
		};

		setTimeout(() => {
			pings = { ...pings, [id]: { state: 'idle' } };
		}, 4000);
	}
	const filteredNotes = $derived.by(() => {
		const search = query.trim();

		return activeNotes
			.filter((note) => {
				if (note.kind === 'task' && !showTasks) return false;
				if (note.kind === 'note' && !showNotes) return false;
				if (note.kind === 'event' && !showEvents) return false;
				return true;
			})
			.map((note) => ({ note, score: search ? noteSearchScore(note, search) : 0 }))
			.filter((entry) => entry.score !== null)
			.sort((first, second) => (second.score ?? 0) - (first.score ?? 0))
			.map((entry) => entry.note);
	});
	const scheduleOptions = [
		{ id: 'today', label: 'Today', icon: Sun },
		{ id: 'three-days', label: 'In 3 days', icon: CalendarClock },
		{ id: 'week', label: 'This week', icon: CalendarRange },
		{ id: 'month', label: 'This month', icon: Calendar }
	] as const;
	const scheduleOption = $derived(
		scheduleOptions.find((option) => option.id === scheduleRange) ?? scheduleOptions[1]
	);
	const ScheduleIcon = $derived(scheduleOption.icon);
	const upcomingItems = $derived.by(() => {
		const now = Date.now();
		const today = new Date();
		const endOfDay = new Date(
			today.getFullYear(),
			today.getMonth(),
			today.getDate(),
			23,
			59,
			59,
			999
		).getTime();
		const days = scheduleRange === 'week' ? 7 : scheduleRange === 'three-days' ? 3 : 30;
		const horizon = scheduleRange === 'today' ? endOfDay : now + days * 86_400_000;

		return activeNotes
			.filter((note) => {
				if (note.kind === 'note' || !note.due) return false;
				if (note.kind === 'task' && note.progress >= 100) return false;

				const at = dueAt(note.due).getTime();
				return at > now && at <= horizon;
			})
			.sort(
				(first, second) =>
					dueAt(first.due as string).getTime() - dueAt(second.due as string).getTime()
			)
			.slice(0, 4);
	});

	onMount(() => {
		initPreferences();
		void loadVault();

		const flushOnHide = () => {
			if (document.visibilityState === 'hidden') void flushSave();
		};
		const flushOnPageHide = () => void flushSave();
		const syncRoute = () => {
			if (ready) applyRouteFromLocation();
		};
		const syncHash = () => {
			if (ready) applySettingsFromLocation();
		};

		document.addEventListener('visibilitychange', flushOnHide);
		window.addEventListener('pagehide', flushOnPageHide);
		window.addEventListener('beforeunload', flushOnPageHide);
		window.addEventListener('popstate', syncRoute);
		window.addEventListener('hashchange', syncHash);

		return () => {
			document.removeEventListener('visibilitychange', flushOnHide);
			window.removeEventListener('pagehide', flushOnPageHide);
			window.removeEventListener('beforeunload', flushOnPageHide);
			window.removeEventListener('popstate', syncRoute);
			window.removeEventListener('hashchange', syncHash);
		};
	});

	async function loadVault() {
		try {
			await openDatabase();

			const stored = await db.vaults.get(VAULT_ID);
			if (stored?.data) {
				const vault = deserializeVault(stored.data);
				notes = vault.notes;
				nextId = vault.nextId;
			} else {
				notes = seedNotes();
				nextId = nextNoteId(notes);
			}
		} catch (error) {
			console.error('KiloKeep: could not open the vault', error);
			notes = seedNotes();
			nextId = nextNoteId(notes);
		} finally {
			ready = true;
			applyRouteFromLocation();
			initSync({
				get: () => ({ notes: notes.map((note) => ({ ...note, tags: [...note.tags] })), nextId }),
				set: applyRemoteVault
			});
		}
	}

	function applyRemoteVault(vault: VaultData) {
		const openStillExists = openId === null || vault.notes.some((note) => note.id === openId);
		notes = vault.notes;
		nextId = vault.nextId;

		if (!openStillExists) {
			openId = null;
			readerMenuOpen = false;
			readerMenuStep = 'main';
			setRoute(null);
		}
	}

	async function flushSave(): Promise<void> {
		await saveChain.catch(() => {});
	}

	function saveNotes(value: Note[], next: number): void {
		saveChain = saveChain
			.catch(() => {})
			.then(async () => {
				await db.vaults.put({
					id: VAULT_ID,
					data: serializeVault({ notes: value, nextId: next })
				});
			})
			.catch((error: unknown) => {
				console.error('KiloKeep: could not save the vault', error);
			});
	}

	$effect(() => {
		// Read the whole list so every edit triggers a save, and take a plain
		// copy now so proxy reads never happen inside the async write.
		const plain = notes.map((note) => ({ ...note }));
		const next = nextId;
		const isReady = ready;

		if (!isReady) return;

		saveNotes(plain, next);
		publishLocalVault({ notes: plain, nextId: next });
	});

	function openSettings(section: SettingsSection = 'appearance') {
		closeMenus();
		settingsSection = section;
		settingsOpen = true;
		setRoute(openId);
	}

	function closeSettings() {
		settingsOpen = false;
		setRoute(openId);
	}

	function selectSettingsSection(section: SettingsSection) {
		settingsSection = section;
		setRoute(openId);
	}

	function exportVaultSettings(): string | null {
		try {
			const file = serializeVaultFile({
				notes: notes.map((note) => ({ ...note })),
				nextId
			});
			const blob = new Blob([file], { type: 'application/json' });
			const url = URL.createObjectURL(blob);
			const link = document.createElement('a');
			link.href = url;
			link.download = `kilokeep-${new Date().toISOString().slice(0, 10)}${VAULT_FILE_EXTENSION}`;
			document.body.append(link);
			link.click();
			link.remove();
			setTimeout(() => URL.revokeObjectURL(url), 1000);
			return null;
		} catch {
			return 'Could not export the vault.';
		}
	}

	async function importVaultSettings(file: File): Promise<string | null> {
		try {
			const text = await file.text();
			const vault = deserializeVaultFile(text);

			await flushSave();
			notes = vault.notes.map((note) => ({ ...note }));
			nextId = vault.nextId;
			openId = null;
			missingId = null;
			calendarOpen = false;
			detailsId = null;
			sidebarHidden = false;
			setRoute(null);

			saveNotes(
				notes.map((note) => ({ ...note })),
				nextId
			);

			return null;
		} catch (error) {
			return error instanceof Error ? error.message : 'Could not import that vault.';
		}
	}

	function setDueDate(value: string) {
		if (!openNote) return;

		if (!value) {
			patchSelected(openNote.kind === 'event' ? { due: null, until: null } : { due: null });
			return;
		}

		if (openNote.kind === 'event') {
			const time = openNote.due?.includes('T') ? openNote.due.slice(11, 16) : '09:00';
			const start = `${value}T${time}`;
			const end =
				openNote.until && openNote.until.slice(0, 10) >= value
					? openNote.until
					: eventPeriodFromDue(start).end;
			patchSelected({ due: start, until: end });
			return;
		}

		const time = openNote.due?.includes('T') ? openNote.due.split('T')[1] : '';
		patchSelected({ due: time ? `${value}T${time}` : value });
	}

	function setDueTime(value: string) {
		if (!openNote?.due) return;

		const date = openNote.due.slice(0, 10);

		if (openNote.kind === 'event') {
			const start = `${date}T${value || '09:00'}`;
			patchSelected({
				due: start,
				until: openNote.until ?? eventPeriodFromDue(start).end
			});
			return;
		}

		patchSelected({ due: value ? `${date}T${value}` : date });
	}

	function setEndDate(value: string) {
		if (!openNote) return;

		if (!value) {
			patchSelected({ until: null });
			return;
		}

		const time = openNote.until?.includes('T') ? openNote.until.slice(11, 16) : '10:00';
		patchSelected({ until: `${value}T${time}` });
	}

	function setEndTime(value: string) {
		if (!openNote?.until) return;

		patchSelected({ until: `${openNote.until.slice(0, 10)}T${value || '10:00'}` });
	}

	function setColor(color: string | null) {
		patchSelected({ color: openNote?.color === color ? null : color });
	}

	function startTagEdit() {
		if (!openNote) return;

		tagEditing = true;
		tagDraft = tagsToText(openNote.tags);
		void tick().then(() => {
			tagInput?.focus();
			tagInput?.select();
		});
	}

	function commitTags() {
		if (!openNote) return;

		const next = parseTags(tagDraft);
		const current = openNote.tags;
		const unchanged =
			next.length === current.length && next.every((tag, index) => tag === current[index]);

		if (!unchanged) patchSelected({ tags: next });
		tagEditing = false;
		tagDraft = '';
	}

	function cancelTagEdit() {
		tagEditing = false;
		tagDraft = '';
	}

	function removeTag(tag: string) {
		if (!openNote) return;
		patchSelected({ tags: openNote.tags.filter((entry) => entry !== tag) });
	}

	function handleTagKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter') {
			event.preventDefault();
			commitTags();
			return;
		}

		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			cancelTagEdit();
		}
	}

	function handleTagBlur() {
		if (!tagEditing) return;
		commitTags();
	}

	function focusTags() {
		if (openNote) {
			startTagEdit();
			return;
		}

		searchInput?.focus();
		searchInput?.select();
	}

	function setRoute(id: number | null): void {
		try {
			const path = id === null ? '/default' : `/default/${id}`;
			const hash = settingsOpen ? `#settings=${settingsSection}` : '';
			window.history.replaceState(window.history.state, '', `${path}${hash}`);
		} catch {
			// History can be unavailable in sandboxed frames.
		}
	}

	/** `#settings=sync` opens Settings on the Sync page, `#settings` on the first. */
	function settingsFromLocation(): SettingsSection | null {
		if (typeof window === 'undefined') return null;
		if (window.location.hash === '#settings') return DEFAULT_SETTINGS_SECTION;

		const match = window.location.hash.match(/^#settings=([a-z-]+)$/);
		return match && isSettingsSection(match[1]) ? match[1] : null;
	}

	function applySettingsFromLocation(): void {
		const section = settingsFromLocation();
		if (!section) {
			settingsOpen = false;
			return;
		}

		settingsOpen = true;
		settingsSection = section;

		// Name the open page straight away when the URL only said `#settings`.
		if (window.location.hash === '#settings') {
			try {
				window.history.replaceState(
					window.history.state,
					'',
					`${window.location.pathname}${window.location.search}#settings=${section}`
				);
			} catch {
				// History can be unavailable in sandboxed frames.
			}
		}
	}

	function routeId(): number | null {
		if (typeof window === 'undefined') return null;
		const match = window.location.pathname.match(/\/default\/(\d+)\/?$/);
		return match ? Number(match[1]) : null;
	}

	function applyRouteFromLocation(): void {
		applySettingsFromLocation();

		const id = routeId();
		if (id === null) {
			openId = null;
			missingId = null;
			return;
		}

		if (notes.some((note) => note.id === id)) {
			openId = id;
			missingId = null;
			calendarOpen = false;
		} else {
			openId = null;
			missingId = id;
			calendarOpen = false;
		}
	}

	function showMissing(id: number): void {
		calendarOpen = false;
		openId = null;
		missingId = id;
		openMenu = null;
		rowMenuId = null;
		readerMenuOpen = false;
		setRoute(id);
	}

	function openNoteById(id: number) {
		if (!notes.some((note) => note.id === id)) {
			showMissing(id);
			return;
		}

		calendarOpen = false;
		missingId = null;
		openId = id;
		openMenu = null;
		rowMenuId = null;
		rowMenuStep = 'main';
		readerMenuOpen = false;
		readerMenuStep = 'main';
		setRoute(id);
	}

	function openDetails(id: number) {
		detailsId = id;
		openMenu = null;
		rowMenuId = null;
		rowMenuStep = 'main';
		readerMenuOpen = false;
		readerMenuStep = 'main';
	}

	function openCalendar() {
		openId = null;
		missingId = null;
		calendarOpen = true;
		openMenu = null;
		rowMenuId = null;
		rowMenuStep = 'main';
		readerMenuOpen = false;
		readerMenuStep = 'main';
		searching = false;
		searchInput?.blur();
		setRoute(null);
	}

	function closeCalendar() {
		calendarOpen = false;
		sidebarHidden = false;
	}

	function closePanel() {
		if (calendarOpen) {
			closeCalendar();
			return;
		}
		closeNote();
	}

	function goToToday() {
		calendarAnchor = todayKey();
	}

	function handleScroll() {
		scrollTop = scrollPane?.scrollTop ?? 0;
	}

	function handleSearchInput() {
		if (scrollPane) scrollPane.scrollTop = 0;
	}

	function clearSearch() {
		query = '';
		searchInput?.focus();
	}

	function acceptTagHint() {
		const hint = tagHint;
		if (!hint) return;

		const match = /(^|\s)(#?)([A-Za-z][A-Za-z0-9_-]*)$/.exec(query);
		if (!match) return;

		query = query.slice(0, query.length - match[0].length) + match[1] + hint.full;
		handleSearchInput();
	}

	function handleSearchKeydown(event: KeyboardEvent) {
		if (event.key === 'Tab' && tagHint) {
			event.preventDefault();
			acceptTagHint();
			return;
		}

		if (event.key !== 'Enter') return;

		event.preventDefault();
		const first = filteredNotes[0];
		if (!first) return;

		openNoteById(first.id);
		searchInput?.blur();
	}

	function closeNote() {
		openId = null;
		missingId = null;
		sidebarHidden = false;
		readerMenuOpen = false;
		readerMenuStep = 'main';
		setRoute(null);
	}

	function startDraft(): void {
		openMenu = null;
		calendarOpen = false;
		missingId = null;
		readerMenuOpen = false;
		readerMenuStep = 'main';
		query = '';
		searching = false;
		searchInput?.blur();
		if (scrollPane) scrollPane.scrollTop = 0;
	}

	function allocateId(): number {
		const id = nextId;
		nextId += 1;
		return id;
	}

	async function addNote() {
		showNotes = true;
		startDraft();

		const note: Note = {
			id: allocateId(),
			uid: createNoteUid(),
			kind: 'note',
			title: '',
			body: '',
			updated: Date.now(),
			progress: 0,
			due: null,
			until: null,
			color: null,
			tags: [],
			deletedAt: 0,
			deletedBy: ''
		};

		notes = [note, ...notes];
		openId = note.id;
		setRoute(note.id);

		await tick();
		titleInput?.focus();
	}

	async function addTask() {
		showTasks = true;
		startDraft();

		const task: Note = {
			id: allocateId(),
			uid: createNoteUid(),
			kind: 'task',
			title: '',
			body: '',
			updated: Date.now(),
			progress: 0,
			due: null,
			until: null,
			color: null,
			tags: [],
			deletedAt: 0,
			deletedBy: ''
		};

		notes = [task, ...notes];
		openId = task.id;
		setRoute(task.id);

		await tick();
		titleInput?.focus();
	}

	async function addEvent() {
		showEvents = true;
		startDraft();

		const period = defaultEventPeriod();
		const event: Note = {
			id: allocateId(),
			uid: createNoteUid(),
			kind: 'event',
			title: '',
			body: '',
			updated: Date.now(),
			progress: 0,
			due: period.start,
			until: period.end,
			color: null,
			tags: [],
			deletedAt: 0,
			deletedBy: ''
		};

		notes = [event, ...notes];
		openId = event.id;
		setRoute(event.id);

		await tick();
		titleInput?.focus();
	}

	function setProgress(id: number, value: number) {
		const progress = Math.min(100, Math.max(0, Math.round(value / 25) * 25));
		const note = notes.find((entry) => entry.id === id);
		if (!note || note.progress === progress) return;

		notes = notes.map((entry) => (entry.id === id ? { ...entry, progress } : entry));
	}

	function toggleProgress(id: number) {
		const note = notes.find((entry) => entry.id === id);
		if (!note) return;

		setProgress(id, note.progress >= 100 ? 0 : 100);
	}

	function startProgressDrag(note: Note, event: PointerEvent) {
		if (note.kind !== 'task' || event.button !== 0) return;

		event.preventDefault();
		event.stopPropagation();

		const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
		progressDrag = {
			id: note.id,
			startY: event.clientY,
			startValue: note.progress,
			moved: false,
			left: Math.min(rect.right + 14, window.innerWidth - 84),
			top: Math.max(12, rect.top - 16)
		};
		progressValue = note.progress;
		progressHolding = false;

		if (progressTimer) clearTimeout(progressTimer);
		progressTimer = setTimeout(() => {
			progressTimer = null;
			if (progressDrag) progressHolding = true;
		}, 250);
	}

	function handleProgressMove(event: PointerEvent) {
		if (!progressDrag) return;

		const delta = progressDrag.startY - event.clientY;
		if (Math.abs(delta) > 3) progressDrag.moved = true;
		if (!progressHolding) return;

		const next = Math.min(
			100,
			Math.max(0, Math.round((progressDrag.startValue + delta * 0.7) / 25) * 25)
		);
		progressValue = next;
		setProgress(progressDrag.id, next);
	}

	function endProgressDrag() {
		if (progressTimer) {
			clearTimeout(progressTimer);
			progressTimer = null;
		}
		if (!progressDrag) return;

		if (!progressHolding && !progressDrag.moved) toggleProgress(progressDrag.id);
		progressDrag = null;
		progressHolding = false;
	}

	function selectSchedule(range: 'today' | 'week' | 'three-days' | 'month') {
		scheduleRange = range;
		openMenu = null;
	}

	function startResize(event: PointerEvent) {
		if (event.button !== 0 || sidebarHidden || !openNote) return;

		event.preventDefault();
		resizeState = { startX: event.clientX, startWidth: listWidth, moved: false };
		resizing = true;
		(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
	}

	function moveResize(event: PointerEvent) {
		if (!resizeState || !shellEl) return;

		const delta = event.clientX - resizeState.startX;
		if (Math.abs(delta) > 2) resizeState.moved = true;
		if (!resizeState.moved) return;

		const total = shellEl.getBoundingClientRect().width;
		const next = resizeState.startWidth + (delta / total) * 100;
		listWidth = Math.min(50, Math.max(20, Math.round(next * 10) / 10));
	}

	function endResize(event: PointerEvent) {
		if (!resizeState) return;

		const target = event.currentTarget as HTMLElement;
		if (target.hasPointerCapture?.(event.pointerId)) {
			target.releasePointerCapture(event.pointerId);
		}
		if (!resizeState.moved) listWidth = 25;

		resizeState = null;
		resizing = false;
	}

	function deleteById(id: number) {
		const at = Date.now();
		const device = syncState.deviceName || 'this';

		notes = notes.map((note) =>
			note.id === id ? { ...note, deletedAt: at, deletedBy: device, updated: at } : note
		);
		if (openId === id) {
			openId = null;
			sidebarHidden = false;
			setRoute(null);
		}
		if (missingId === id) {
			missingId = null;
			setRoute(null);
		}
		if (detailsId === id) detailsId = null;
		rowMenuId = null;
		readerMenuOpen = false;
		readerMenuStep = 'main';
	}

	function restoreNote(id: number) {
		notes = notes.map((note) =>
			note.id === id ? { ...note, deletedAt: 0, deletedBy: '', updated: Date.now() } : note
		);
	}

	function patchSelected(
		patch: Partial<Pick<Note, 'title' | 'body' | 'progress' | 'due' | 'until' | 'color' | 'tags'>>
	) {
		if (!openNote) return;

		const id = openNote.id;
		notes = notes.map((note) =>
			note.id === id ? { ...note, ...patch, updated: Date.now() } : note
		);
	}

	function closeMenus() {
		openMenu = null;
		rowMenuId = null;
		rowMenuStep = 'main';
		readerMenuOpen = false;
		readerMenuStep = 'main';
	}

	const KIND_LABEL: Record<NoteKind, string> = {
		note: 'Note',
		task: 'Task',
		event: 'Event'
	};

	function otherKinds(kind: NoteKind): NoteKind[] {
		return (['note', 'task', 'event'] as NoteKind[]).filter((entry) => entry !== kind);
	}

	function conversionLosses(note: Note, kind: NoteKind): string[] {
		if (note.kind === kind) return [];

		const losses: string[] = [];

		if (note.kind === 'task' && kind === 'note' && note.due) {
			losses.push('Date and time');
		}

		if (note.kind === 'event' && kind !== 'event') {
			if (note.due || note.until) {
				losses.push(kind === 'note' ? 'Date and time period' : 'End time');
			}
			if (note.color) losses.push('Color');
		}

		return losses;
	}

	function convertNote(id: number, kind: NoteKind) {
		const note = notes.find((entry) => entry.id === id);
		if (!note || note.kind === kind) return;

		const next: Note = { ...note, kind, updated: Date.now() };

		if (kind === 'note') {
			next.progress = 0;
			next.due = null;
			next.until = null;
			next.color = null;
		} else if (kind === 'task') {
			next.progress = 0;
			next.until = null;
			next.color = null;
		} else {
			next.progress = 0;
			if (next.due) {
				const period = eventPeriodFromDue(next.due);
				next.due = period.start;
				next.until = next.until ?? period.end;
			} else {
				const period = defaultEventPeriod();
				next.due = period.start;
				next.until = period.end;
			}
		}

		notes = notes.map((entry) => (entry.id === id ? next : entry));
		rowMenuId = null;
		rowMenuStep = 'main';
		readerMenuOpen = false;
		readerMenuStep = 'main';
		pendingConvert = null;
	}

	function requestConvert(note: Note, kind: NoteKind) {
		if (note.kind === kind) return;

		if (conversionLosses(note, kind).length > 0) {
			pendingConvert = { id: note.id, kind };
			rowMenuId = null;
			rowMenuStep = 'main';
			readerMenuOpen = false;
			readerMenuStep = 'main';
			return;
		}

		convertNote(note.id, kind);
	}

	function resetFilters() {
		showTasks = true;
		showNotes = true;
		showEvents = true;
	}

	function focusSearch() {
		searchInput?.focus();
		searchInput?.select();
	}

	function isTypingTarget(target: EventTarget | null): boolean {
		const element = target as HTMLElement | null;
		if (!element) return false;
		return (
			element.isContentEditable ||
			element.tagName === 'INPUT' ||
			element.tagName === 'TEXTAREA' ||
			element.tagName === 'SELECT'
		);
	}

	function openNewMenu() {
		startDraft();
		sidebarHidden = false;
		openMenu = 'plus';
	}

	function toggleShortcuts() {
		openMenu = null;
		rowMenuId = null;
		if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
		searching = false;
		shortcutsOpen = !shortcutsOpen;
	}

	function handleShortcutKeydown(event: KeyboardEvent) {
		if (settingsOpen || pendingConvert || detailsId !== null) return;

		const mod = event.metaKey || event.ctrlKey;
		const key = event.key.toLowerCase();

		if (mod && (event.key === '/' || event.code === 'Slash')) {
			event.preventDefault();
			event.stopPropagation();
			toggleShortcuts();
			return;
		}

		if (shortcutsOpen) return;

		if (mod && (event.code === 'Space' || key === ' ')) {
			event.preventDefault();
			event.stopPropagation();
			focusSearch();
			return;
		}

		if (mod && event.shiftKey && key === 'k') {
			event.preventDefault();
			event.stopPropagation();
			if (openNote) {
				editorRef?.find();
			} else {
				focusSearch();
			}
			return;
		}

		if (mod && !event.shiftKey && key === 'k') {
			event.preventDefault();
			event.stopPropagation();
			focusSearch();
			return;
		}

		if (mod && !event.shiftKey && key === 'g') {
			event.preventDefault();
			event.stopPropagation();
			focusTags();
			return;
		}

		if (mod && !event.shiftKey && key === 'd') {
			event.preventDefault();
			event.stopPropagation();
			focusTags();
			return;
		}

		if (mod && event.altKey && !event.shiftKey && (key === 'n' || event.code === 'KeyN')) {
			event.preventDefault();
			event.stopPropagation();
			openNewMenu();
			return;
		}

		if (mod && !event.altKey && !event.shiftKey && key === 'n') {
			// Browsers reserve Ctrl/Cmd + N for a new window and do not let pages
			// intercept it, so the menu shortcut lives on Ctrl/Cmd + Alt + N.
			event.preventDefault();
			event.stopPropagation();
			openNewMenu();
		}
	}

	function handleWindowKeydown(event: KeyboardEvent) {
		if (settingsOpen || pendingConvert || shortcutsOpen || detailsId !== null) {
			return;
		}

		// The editor or another control already handled this key (for example
		// Escape closing the in-editor find panel).
		if (event.defaultPrevented) return;

		if (openMenu === 'plus' && !event.metaKey && !event.ctrlKey && !event.altKey) {
			if (
				(event.key === '1' || event.key === '2' || event.key === '3') &&
				!isTypingTarget(event.target)
			) {
				event.preventDefault();
				if (event.key === '1') void addNote();
				else if (event.key === '2') void addTask();
				else void addEvent();
				return;
			}
		}

		if (event.key === 'Escape') {
			if (searching || document.activeElement === searchInput) {
				searchInput?.blur();
				searching = false;
				if (query) query = '';
				return;
			}
			if (rowMenuId !== null) {
				rowMenuId = null;
				rowMenuStep = 'main';
				return;
			}
			if (readerMenuOpen) {
				readerMenuOpen = false;
				readerMenuStep = 'main';
				return;
			}
			if (openMenu) {
				closeMenus();
				return;
			}
			if (panelOpen) closePanel();
		}
	}
</script>

<svelte:head>
	<title>Default · KiloKeep</title>
	<meta
		name="description"
		content="A quiet, local-first vault for notes, tasks, events, and schedules."
	/>
</svelte:head>

<svelte:window
	onkeydowncapture={handleShortcutKeydown}
	onkeydown={handleWindowKeydown}
	onpointermove={handleProgressMove}
	onpointerup={endProgressDrag}
	onpointercancel={endProgressDrag}
/>

{#if openMenu || rowMenuId !== null || readerMenuOpen}
	<div
		class="scrim"
		role="presentation"
		onclick={closeMenus}
		transition:fade={{ duration: prefersReducedMotion.current ? 0 : 120 }}
	></div>
{/if}

<main class="page" class:is-open={panelOpen} class:is-searching={searching}>
	<div
		bind:this={shellEl}
		class="shell"
		class:is-open={panelOpen}
		class:is-sidebar-hidden={sidebarHidden}
		class:is-resizing={resizing}
		style="--list-width: {listWidth}%"
	>
		<section
			class="list-pane"
			aria-label="Notes and tasks"
			aria-hidden={sidebarHidden && panelOpen}
			inert={sidebarHidden && panelOpen}
			style="--title-scale: {titleScale}"
		>
			<header class="list-header" class:is-scrolled={scrollTop > 2}>
				<div class="brand">
					<img class="brand-icon" src={logo} alt="" width="15" height="15" />
					<span>KiloKeep</span>
				</div>

				<div class="vault-row">
					<div class="vault">
						<h1>Default</h1>
						<button
							type="button"
							class="vault-switch"
							aria-label="Switch vault — coming soon"
							use:tooltip={'Switching vaults is coming soon'}
							disabled
						>
							<ChevronDown size={15} strokeWidth={1.75} aria-hidden="true" />
						</button>
					</div>

					<div class="header-actions">
						{#if syncState.enabled}
							<div class="menu-wrap">
								<button
									type="button"
									class="icon-button"
									class:is-syncing={syncState.status === 'connecting'}
									class:is-sync-error={syncState.status === 'error'}
									class:is-synced={syncState.status === 'live'}
									aria-label="Sync"
									use:tooltip={'Sync vault'}
									aria-haspopup="menu"
									aria-expanded={openMenu === 'sync'}
									onclick={() => (openMenu = openMenu === 'sync' ? null : 'sync')}
								>
									<RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
								</button>

								{#if openMenu === 'sync'}
									<div
										class="menu sync-menu"
										role="menu"
										transition:fly={{
											y: prefersReducedMotion.current ? 0 : -4,
											duration: prefersReducedMotion.current ? 0 : 110
										}}
									>
										{#if syncState.error}
											<p class="sync-error">{syncState.error}</p>
										{/if}

										<div class="sync-group">
											<p class="sync-group-label">
												<Wifi size={11} strokeWidth={2} aria-hidden="true" />
												Online — will sync
											</p>

											{#each onlineDevices as device (device.id)}
												<div class="sync-device">
													<span class="sync-dot is-live"></span>
													<span class="sync-device-name" title={device.name}>
														{device.name}{device.self ? ' (this device)' : ''}
													</span>
													<span class="sync-version" class:is-older={device.version === 'older'}>
														{device.version === 'latest' ? 'Latest' : 'Older'}
													</span>
													{#if !device.self}
														<button
															type="button"
															class="ping-button"
															aria-label={`Ping ${device.name}`}
															use:tooltip={`Ping ${device.name}`}
															onclick={() => void pingRow(device.id)}
														>
															{#if pings[device.id]?.state === 'pinging'}
																<span class="is-spinning">
																	<RefreshCw size={11} strokeWidth={2} aria-hidden="true" />
																</span>
															{:else if pings[device.id]?.state === 'ok'}
																<span class="ping-result">{pings[device.id]?.ms} ms</span>
															{:else if pings[device.id]?.state === 'fail'}
																<span class="ping-result is-fail">No reply</span>
															{:else}
																<Activity size={12} strokeWidth={1.9} aria-hidden="true" />
															{/if}
														</button>
													{/if}
												</div>
											{/each}
										</div>

										{#if offlineDevices.length}
											<div class="sync-group is-offline">
												<p class="sync-group-label">
													<WifiOff size={11} strokeWidth={2} aria-hidden="true" />
													Offline — won't sync
												</p>

												{#each offlineDevices as device (device.id)}
													<div class="sync-device">
														<span class="sync-dot"></span>
														<span class="sync-device-name" title={device.name}>
															{device.name}
														</span>
														<span class="sync-version" class:is-older={device.version === 'older'}>
															{device.version === 'latest' ? 'Latest' : 'Older'}
														</span>
													</div>
												{/each}
											</div>
										{/if}

										<p class="sync-relay" title={syncState.relay}>
											{syncState.relay || 'Finding a server…'}
										</p>

										{#if !syncState.autosync}
											<button
												type="button"
												role="menuitem"
												disabled={syncState.syncing}
												onclick={() => void syncNow()}
											>
												<span class="menu-item">
													<span class:is-spinning={syncState.syncing}>
														<RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
													</span>
													<span>{syncState.syncing ? 'Syncing…' : 'Sync now'}</span>
												</span>
											</button>
										{/if}
										<button type="button" role="menuitem" onclick={() => openSettings('sync')}>
											<span class="menu-item">
												<Settings size={14} strokeWidth={1.75} aria-hidden="true" />
												<span>Sync settings</span>
											</span>
										</button>
									</div>
								{/if}
							</div>
						{/if}

						<div class="menu-wrap">
							<button
								type="button"
								class="icon-button"
								class:is-filtered={!showTasks || !showNotes || !showEvents}
								aria-label="Filter"
								use:tooltip={'Filter items'}
								aria-haspopup="menu"
								aria-expanded={openMenu === 'filter'}
								onclick={() => (openMenu = openMenu === 'filter' ? null : 'filter')}
							>
								<Filter size={17} strokeWidth={1.75} aria-hidden="true" />
							</button>

							{#if openMenu === 'filter'}
								<div
									class="menu filter-menu"
									role="menu"
									transition:fly={{
										y: prefersReducedMotion.current ? 0 : -4,
										duration: prefersReducedMotion.current ? 0 : 110
									}}
								>
									<p class="menu-heading">Type</p>
									<button
										type="button"
										role="menuitemcheckbox"
										aria-checked={showTasks}
										onclick={() => (showTasks = !showTasks)}
									>
										<span class="menu-check" class:is-on={showTasks}>
											{#if showTasks}<Check size={11} strokeWidth={3} aria-hidden="true" />{/if}
										</span>
										<span>Task</span>
									</button>
									<button
										type="button"
										role="menuitemcheckbox"
										aria-checked={showNotes}
										onclick={() => (showNotes = !showNotes)}
									>
										<span class="menu-check" class:is-on={showNotes}>
											{#if showNotes}<Check size={11} strokeWidth={3} aria-hidden="true" />{/if}
										</span>
										<span>Note</span>
									</button>
									<button
										type="button"
										role="menuitemcheckbox"
										aria-checked={showEvents}
										onclick={() => (showEvents = !showEvents)}
									>
										<span class="menu-check" class:is-on={showEvents}>
											{#if showEvents}<Check size={11} strokeWidth={3} aria-hidden="true" />{/if}
										</span>
										<span>Event</span>
									</button>
								</div>
							{/if}
						</div>

						<div class="menu-wrap">
							<button
								type="button"
								class="icon-button"
								aria-label="More options"
								use:tooltip={'More options'}
								aria-haspopup="menu"
								aria-expanded={openMenu === 'notes'}
								onclick={() => (openMenu = openMenu === 'notes' ? null : 'notes')}
							>
								<Ellipsis size={18} strokeWidth={1.75} aria-hidden="true" />
							</button>

							{#if openMenu === 'notes'}
								<div
									class="menu"
									role="menu"
									transition:fly={{
										y: prefersReducedMotion.current ? 0 : -4,
										duration: prefersReducedMotion.current ? 0 : 110
									}}
								>
									<button type="button" role="menuitem" onclick={toggleShortcuts}>
										<span class="menu-item">
											<Keyboard size={14} strokeWidth={1.75} aria-hidden="true" />
											<span>Keyboard shortcuts</span>
										</span>
										<span class="menu-keys">
											<Keycap value="ctrl" />
											<Keycap value="/" />
										</span>
									</button>
									<button type="button" role="menuitem" onclick={() => openSettings()}>
										<span class="menu-item">
											<Settings size={14} strokeWidth={1.75} aria-hidden="true" />
											<span>Settings</span>
										</span>
									</button>
								</div>
							{/if}
						</div>

						<div class="menu-wrap">
							<button
								type="button"
								class="icon-button"
								aria-label="Create"
								use:tooltip={'Create new item'}
								aria-haspopup="menu"
								aria-expanded={openMenu === 'plus'}
								onclick={() => (openMenu = openMenu === 'plus' ? null : 'plus')}
							>
								<Plus size={18} strokeWidth={1.75} aria-hidden="true" />
							</button>

							{#if openMenu === 'plus'}
								<div
									class="menu plus-menu"
									role="menu"
									transition:fly={{
										y: prefersReducedMotion.current ? 0 : -4,
										duration: prefersReducedMotion.current ? 0 : 110
									}}
								>
									<button type="button" role="menuitem" onclick={addNote}>
										<span class="menu-item">
											<FileText size={14} strokeWidth={1.75} aria-hidden="true" />
											<span>New note</span>
										</span>
										<Keycap value="1" />
									</button>
									<button type="button" role="menuitem" onclick={addTask}>
										<span class="menu-item">
											<SquareCheckBig size={14} strokeWidth={1.75} aria-hidden="true" />
											<span>New task</span>
										</span>
										<Keycap value="2" />
									</button>
									<button type="button" role="menuitem" onclick={addEvent}>
										<span class="menu-item">
											<Calendar size={14} strokeWidth={1.75} aria-hidden="true" />
											<span>New event</span>
										</span>
										<Keycap value="3" />
									</button>
								</div>
							{/if}
						</div>
					</div>
				</div>

				<label class="search-field">
					<Search size={15} strokeWidth={1.75} aria-hidden="true" />
					<input
						bind:this={searchInput}
						bind:value={query}
						type="search"
						placeholder="Search..."
						aria-label="Search"
						autocomplete="off"
						spellcheck="false"
						onfocus={() => {
							searching = true;
							openMenu = null;
						}}
						onblur={() => (searching = false)}
						oninput={handleSearchInput}
						onkeydown={handleSearchKeydown}
					/>
					<span class="search-mirror" bind:this={searchMirror} aria-hidden="true">{query}</span>
					{#if tagHint}
						<span class="search-ghost" aria-hidden="true" style="left: {searchGhostLeft}px">
							<span class="search-ghost-text">{tagHint.completion}</span>
							<Keycap value="tab" />
						</span>
					{/if}
					{#if query}
						<button
							type="button"
							class="search-clear"
							aria-label="Clear search"
							use:tooltip={'Clear search'}
							onmousedown={(event) => {
								event.preventDefault();
								clearSearch();
							}}
						>
							<X size={13} strokeWidth={2} aria-hidden="true" />
						</button>
					{:else}
						<span class="search-keys" use:tooltip={'Ctrl + Space'}>
							<Keycap value="ctrl" />
							<Keycap value="space" />
						</span>
					{/if}
				</label>
			</header>

			<div class="list-scroll" bind:this={scrollPane} onscroll={handleScroll}>
				{#if !searching}
					<section
						class="frame-card"
						aria-label="Upcoming items"
						transition:slide={{ duration: prefersReducedMotion.current ? 0 : 190 }}
					>
						<header class="frame-head">
							<ScheduleIcon size={16} strokeWidth={1.75} aria-hidden="true" />
							<h2>{scheduleOption.label}</h2>

							<div class="schedule-wrap">
								<button
									type="button"
									class="schedule-toggle"
									aria-label="Schedule range"
									use:tooltip={'Change schedule range'}
									aria-haspopup="menu"
									aria-expanded={openMenu === 'schedule'}
									onclick={() => (openMenu = openMenu === 'schedule' ? null : 'schedule')}
								>
									<ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" />
								</button>

								{#if openMenu === 'schedule'}
									<div
										class="menu schedule-menu"
										role="menu"
										transition:fly={{
											y: prefersReducedMotion.current ? 0 : -4,
											duration: prefersReducedMotion.current ? 0 : 110
										}}
									>
										{#each scheduleOptions as range (range.id)}
											{@const RangeIcon = range.icon}
											<button
												type="button"
												role="menuitemradio"
												aria-checked={scheduleRange === range.id}
												onclick={() => selectSchedule(range.id)}
											>
												<span class="menu-item">
													<RangeIcon size={14} strokeWidth={1.75} aria-hidden="true" />
													<span>{range.label}</span>
												</span>
												{#if scheduleRange === range.id}
													<Check size={13} strokeWidth={2.5} aria-hidden="true" />
												{/if}
											</button>
										{/each}
									</div>
								{/if}
							</div>

							<button
								type="button"
								class="schedule-calendar"
								class:is-active={calendarOpen}
								aria-label="Open calendar"
								use:tooltip={calendarOpen ? 'Close calendar' : 'Open calendar'}
								onclick={() => (calendarOpen ? closeCalendar() : openCalendar())}
							>
								<CalendarDays size={15} strokeWidth={1.75} aria-hidden="true" />
							</button>
						</header>

						{#if upcomingItems.length > 0}
							<ul class="frame-list">
								{#each upcomingItems as item (item.id)}
									<li
										in:fly={{
											y: prefersReducedMotion.current ? 0 : 5,
											duration: prefersReducedMotion.current ? 0 : 160
										}}
										out:fade={{ duration: prefersReducedMotion.current ? 0 : 100 }}
										animate:flip={{ duration: prefersReducedMotion.current ? 0 : 160 }}
									>
										<div
											class="frame-task"
											class:is-done={item.kind === 'task' && item.progress >= 100}
										>
											{#if item.kind === 'task'}
												<ProgressCheck
													progress={item.progress}
													label={item.progress >= 100 ? 'Mark as not done' : 'Mark as done'}
													tooltipText={item.progress >= 100 ? 'Mark as not done' : 'Mark as done'}
													onclick={() => toggleProgress(item.id)}
												/>
											{:else if item.color}
												<span
													class="event-dot"
													style="background: {colorValue(item.color)}"
													aria-hidden="true"
												></span>
											{:else}
												<span class="event-dot is-muted" aria-hidden="true"></span>
											{/if}

											<button
												type="button"
												class="frame-task-open"
												onclick={() => openNoteById(item.id)}
											>
												<span class="frame-task-title">
													{item.title || `Untitled ${item.kind}`}
												</span>
											</button>

											{#if item.due}
												<span class="due-pill">
													{item.kind === 'event'
														? formatPeriod(item.due, item.until)
														: formatDue(item.due)}
												</span>
											{/if}
										</div>
									</li>
								{/each}
							</ul>
						{:else}
							<p class="frame-empty">Nothing scheduled ahead.</p>
						{/if}
					</section>
				{/if}

				{#if !ready}
					<div class="list-empty">
						<p>Opening vault…</p>
					</div>
				{:else if activeNotes.length === 0}
					<div class="list-empty">
						<p>Nothing here yet.</p>
						<button type="button" class="text-button" onclick={addNote}>Start one</button>
					</div>
				{:else if filteredNotes.length === 0}
					<div class="list-empty">
						{#if query.trim()}
							<p>No results for “{query.trim()}”.</p>
							<button type="button" class="text-button" onclick={() => (query = '')}>
								Clear search
							</button>
						{:else}
							<p>Nothing matches this filter.</p>
							<button type="button" class="text-button" onclick={resetFilters}>
								Reset filters
							</button>
						{/if}
					</div>
				{:else}
					<ul class="note-list">
						{#each filteredNotes as note (note.id)}
							{@const isTask = note.kind === 'task'}
							{@const isEvent = note.kind === 'event'}
							<li
								in:fly={{
									y: prefersReducedMotion.current ? 0 : 5,
									duration: prefersReducedMotion.current ? 0 : 110
								}}
								out:fade={{ duration: prefersReducedMotion.current ? 0 : 100 }}
								animate:flip={{ duration: prefersReducedMotion.current ? 0 : 110 }}
							>
								<div
									class="item-row"
									class:is-active={note.id === openId}
									class:is-done={isTask && note.progress >= 100}
								>
									{#if isTask}
										<ProgressCheck
											progress={note.progress}
											label={note.progress >= 100 ? 'Mark as not done' : 'Mark as done'}
											tooltipText={note.progress >= 100 ? 'Mark as not done' : 'Mark as done'}
											onclick={() => toggleProgress(note.id)}
										/>
									{/if}

									<button
										type="button"
										class="row-open"
										aria-current={note.id === openId ? 'true' : undefined}
										onclick={() => openNoteById(note.id)}
									>
										{#if isTask || isEvent}
											<span class="row-head task-line">
												{#if isEvent}
													<span
														class="event-dot"
														class:is-muted={!note.color}
														style={note.color ? `background: ${colorValue(note.color)}` : ''}
														aria-hidden="true"
													></span>
												{/if}
												<span class="row-title">
													{note.title || `Untitled ${note.kind}`}
												</span>
												{#if note.body.trim()}
													<span class="row-inline">{preview(note)}</span>
												{/if}
												{#if note.due}
													<span class="row-due">
														{#if isEvent}
															{formatPeriod(note.due, note.until)}
														{:else}
															{formatDue(note.due)}
														{/if}
													</span>
												{:else}
													<span class="row-when">{formatWhen(note.updated)}</span>
												{/if}
											</span>
										{:else}
											<span class="row-head">
												<span class="row-title">{note.title || 'Untitled'}</span>
												<span class="row-when">{formatWhen(note.updated)}</span>
											</span>
											<span class="row-preview">{preview(note)}</span>
										{/if}
									</button>

									<div class="row-menu-wrap" class:is-open={rowMenuId === note.id}>
										<button
											type="button"
											class="row-more"
											aria-label="More options"
											use:tooltip={'Item actions'}
											aria-haspopup="menu"
											aria-expanded={rowMenuId === note.id}
											onclick={() => {
												rowMenuId = rowMenuId === note.id ? null : note.id;
												rowMenuStep = 'main';
											}}
										>
											<Ellipsis size={16} strokeWidth={1.75} aria-hidden="true" />
										</button>

										{#if rowMenuId === note.id}
											<div
												class="row-menu"
												role="menu"
												transition:fly={{
													y: prefersReducedMotion.current ? 0 : -3,
													duration: prefersReducedMotion.current ? 0 : 110
												}}
											>
												{#if rowMenuStep === 'convert'}
													<p class="menu-heading">Convert to</p>
													{#each otherKinds(note.kind) as kind (kind)}
														<button
															type="button"
															role="menuitem"
															onclick={() => requestConvert(note, kind)}
														>
															<span class="menu-item">
																{#if kind === 'task'}
																	<Check size={14} strokeWidth={1.75} aria-hidden="true" />
																{:else if kind === 'event'}
																	<Calendar size={14} strokeWidth={1.75} aria-hidden="true" />
																{:else}
																	<FileText size={14} strokeWidth={1.75} aria-hidden="true" />
																{/if}
																<span>{KIND_LABEL[kind]}</span>
															</span>
														</button>
													{/each}
													<button
														type="button"
														class="menu-back"
														role="menuitem"
														onclick={() => (rowMenuStep = 'main')}
													>
														Back
													</button>
												{:else}
													<button
														type="button"
														role="menuitem"
														onclick={() => openDetails(note.id)}
													>
														<span class="menu-item">
															<Info size={14} strokeWidth={1.75} aria-hidden="true" />
															<span>Details</span>
														</span>
														<span class="menu-meta">#{note.id}</span>
													</button>
													<button
														type="button"
														role="menuitem"
														onclick={() => (rowMenuStep = 'convert')}
													>
														<span class="menu-item">
															<ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />
															<span>Convert to</span>
														</span>
													</button>
													<button
														type="button"
														class="danger"
														role="menuitem"
														onclick={() => deleteById(note.id)}
													>
														<span class="menu-item">
															<Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
															<span>Delete</span>
														</span>
													</button>
												{/if}
											</div>
										{/if}
									</div>
								</div>
							</li>
						{/each}
					</ul>
				{/if}
			</div>
		</section>

		{#if panelOpen && !sidebarHidden}
			<button
				type="button"
				class="resizer"
				aria-label="Resize sidebar. Click to reset the 1:3 layout."
				use:tooltip={'Drag to resize · click to reset'}
				onpointerdown={startResize}
				onpointermove={moveResize}
				onpointerup={endResize}
				onpointercancel={endResize}
				onkeydown={(event: KeyboardEvent) => {
					if (event.key === 'ArrowLeft') {
						event.preventDefault();
						listWidth = Math.max(20, Math.round((listWidth - 1) * 10) / 10);
					} else if (event.key === 'ArrowRight') {
						event.preventDefault();
						listWidth = Math.min(50, Math.round((listWidth + 1) * 10) / 10);
					} else if (event.key === 'Home' || event.key === 'Enter') {
						event.preventDefault();
						listWidth = 25;
					}
				}}
			></button>
		{/if}

		<section
			class="reader"
			style="--reader-scale: {preferences.readerScale}"
			aria-label={calendarOpen
				? 'Calendar'
				: missingId !== null
					? 'Item not found'
					: openNote?.kind === 'task'
						? 'Open task'
						: openNote?.kind === 'event'
							? 'Open event'
							: 'Open note'}
			aria-hidden={!panelOpen}
		>
			{#if calendarOpen}
				<div
					class="reader-inner"
					transition:fly={{
						x: prefersReducedMotion.current ? 0 : 10,
						duration: prefersReducedMotion.current ? 0 : 170
					}}
				>
					<header class="reader-bar">
						<div class="window-controls">
							<button
								type="button"
								class="close-button"
								aria-label="Close calendar"
								use:tooltip={'Close calendar'}
								onclick={closeCalendar}
							>
								<span class="close-icon">
									<X size={14} strokeWidth={2.25} aria-hidden="true" />
								</span>
								<span class="back-icon">
									<ArrowLeft size={14} strokeWidth={2.25} aria-hidden="true" />
								</span>
							</button>

							<button
								type="button"
								class="fullscreen-button"
								aria-label={sidebarHidden ? 'Show sidebar' : 'Hide sidebar'}
								use:tooltip={sidebarHidden ? 'Show sidebar' : 'Hide sidebar'}
								onclick={() => (sidebarHidden = !sidebarHidden)}
							>
								{#if sidebarHidden}
									<Minimize2 size={12} strokeWidth={2.25} aria-hidden="true" />
								{:else}
									<Maximize2 size={12} strokeWidth={2.25} aria-hidden="true" />
								{/if}
							</button>

							<button type="button" class="today-button" onclick={goToToday}>Today</button>
						</div>

						<span class="reader-when">
							{calendarCount}
							{calendarCount === 1 ? 'scheduled item' : 'scheduled items'}
						</span>
					</header>

					<CalendarPanel
						notes={activeNotes}
						view={calendarView}
						anchor={calendarAnchor}
						weekStart={preferences.weekStart}
						onViewChange={(next) => {
							calendarView = next as CalendarView;
						}}
						onAnchorChange={(next) => {
							calendarAnchor = next as string;
						}}
						onOpenNote={openNoteById}
					/>
				</div>
			{:else if openNote && openNote.deletedAt}
				<div
					class="reader-inner"
					transition:fly={{
						x: prefersReducedMotion.current ? 0 : 10,
						duration: prefersReducedMotion.current ? 0 : 170
					}}
				>
					<header class="reader-bar">
						<div class="window-controls">
							<button
								type="button"
								class="close-button"
								aria-label="Close"
								use:tooltip={'Back to the list'}
								onclick={closeNote}
							>
								<span class="close-icon">
									<X size={14} strokeWidth={2.25} aria-hidden="true" />
								</span>
								<span class="back-icon">
									<ArrowLeft size={14} strokeWidth={2.25} aria-hidden="true" />
								</span>
							</button>
						</div>

						<span class="reader-when">Deleted</span>
					</header>

					<div class="reader-scroll">
						<div class="deleted-panel">
							<span class="deleted-icon">
								<Trash2 size={22} strokeWidth={1.5} aria-hidden="true" />
							</span>
							<h2>Item deleted on {openNote.deletedBy || 'another'} device.</h2>
							<p>The item is still here, so you can bring it back.</p>
							<button type="button" class="text-button" onclick={() => restoreNote(openNote.id)}>
								Restore
							</button>
						</div>
					</div>
				</div>
			{:else if openNote}
				<div
					class="reader-inner"
					transition:fly={{
						x: prefersReducedMotion.current ? 0 : 10,
						duration: prefersReducedMotion.current ? 0 : 170
					}}
				>
					<header class="reader-bar">
						<div class="window-controls">
							<button
								type="button"
								class="close-button"
								aria-label="Close"
								use:tooltip={'Close item'}
								onclick={closeNote}
							>
								<span class="close-icon">
									<X size={14} strokeWidth={2.25} aria-hidden="true" />
								</span>
								<span class="back-icon">
									<ArrowLeft size={14} strokeWidth={2.25} aria-hidden="true" />
								</span>
							</button>

							<button
								type="button"
								class="fullscreen-button"
								aria-label={sidebarHidden ? 'Show sidebar' : 'Hide sidebar'}
								use:tooltip={sidebarHidden ? 'Show sidebar' : 'Hide sidebar'}
								onclick={() => (sidebarHidden = !sidebarHidden)}
							>
								{#if sidebarHidden}
									<Minimize2 size={12} strokeWidth={2.25} aria-hidden="true" />
								{:else}
									<Maximize2 size={12} strokeWidth={2.25} aria-hidden="true" />
								{/if}
							</button>

							<div class="reader-menu-wrap">
								<button
									type="button"
									class="more-button"
									class:is-open={readerMenuOpen}
									aria-label="Item actions"
									use:tooltip={'Item actions'}
									aria-haspopup="menu"
									aria-expanded={readerMenuOpen}
									onclick={() => {
										openMenu = null;
										rowMenuId = null;
										readerMenuStep = 'main';
										readerMenuOpen = !readerMenuOpen;
									}}
								>
									<Ellipsis size={13} strokeWidth={2.1} aria-hidden="true" />
								</button>

								{#if readerMenuOpen}
									<div
										class="row-menu reader-menu"
										role="menu"
										transition:fly={{
											y: prefersReducedMotion.current ? 0 : -3,
											duration: prefersReducedMotion.current ? 0 : 110
										}}
									>
										{#if readerMenuStep === 'convert'}
											<p class="menu-heading">Convert to</p>
											{#each otherKinds(openNote.kind) as kind (kind)}
												<button
													type="button"
													role="menuitem"
													onclick={() => requestConvert(openNote, kind)}
												>
													<span class="menu-item">
														{#if kind === 'task'}
															<Check size={14} strokeWidth={1.75} aria-hidden="true" />
														{:else if kind === 'event'}
															<Calendar size={14} strokeWidth={1.75} aria-hidden="true" />
														{:else}
															<FileText size={14} strokeWidth={1.75} aria-hidden="true" />
														{/if}
														<span>{KIND_LABEL[kind]}</span>
													</span>
												</button>
											{/each}
											<button
												type="button"
												class="menu-back"
												role="menuitem"
												onclick={() => (readerMenuStep = 'main')}
											>
												Back
											</button>
										{:else}
											<button
												type="button"
												role="menuitem"
												onclick={() => openDetails(openNote.id)}
											>
												<span class="menu-item">
													<Info size={14} strokeWidth={1.75} aria-hidden="true" />
													<span>Details</span>
												</span>
												<span class="menu-meta">#{openNote.id}</span>
											</button>
											<button
												type="button"
												role="menuitem"
												onclick={() => (readerMenuStep = 'convert')}
											>
												<span class="menu-item">
													<ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />
													<span>Convert to</span>
												</span>
											</button>
											<Slider
												label="Text size"
												suffix="%"
												value={preferences.readerScale * 100}
												min={READER_SCALE_MIN * 100}
												max={READER_SCALE_MAX * 100}
												step={READER_SCALE_STEP * 100}
												defaultValue={100}
												onchange={(next) => setReaderScale(next / 100)}
											>
												{#snippet icon()}
													<Type size={14} strokeWidth={1.75} aria-hidden="true" />
												{/snippet}
											</Slider>

											<button
												type="button"
												class="danger"
												role="menuitem"
												onclick={() => deleteById(openNote.id)}
											>
												<span class="menu-item">
													<Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
													<span>Delete</span>
												</span>
											</button>
										{/if}
									</div>
								{/if}
							</div>
						</div>

						<span class="reader-when">{formatWhen(openNote.updated)}</span>
					</header>

					<div class="reader-scroll">
						<div
							class="title-row"
							class:is-task={openNote.kind === 'task'}
							class:is-event={openNote.kind === 'event'}
						>
							{#if openNote.kind === 'task'}
								<ProgressCheck
									large
									progress={openNote.progress}
									label="Task progress — click to toggle, hold and drag to set"
									tooltipText="Click to toggle · hold and drag to set progress"
									onpointerdown={(event: PointerEvent) => startProgressDrag(openNote, event)}
									onkeydown={(event: KeyboardEvent) => {
										if (event.key === ' ' || event.key === 'Enter') {
											event.preventDefault();
											toggleProgress(openNote.id);
										}
									}}
								/>
							{:else if openNote.kind === 'event'}
								<span
									class="event-dot large"
									class:is-muted={!openNote.color}
									style={openNote.color ? `background: ${colorValue(openNote.color)}` : ''}
									aria-hidden="true"
								></span>
							{/if}

							<input
								bind:this={titleInput}
								class="title-input"
								class:is-done={openNote.kind === 'task' && openNote.progress >= 100}
								type="text"
								placeholder={openNote.kind === 'event'
									? 'Event'
									: openNote.kind === 'task'
										? 'Task'
										: 'Title'}
								aria-label={openNote.kind === 'task'
									? 'Task title'
									: openNote.kind === 'event'
										? 'Event title'
										: 'Title'}
								value={openNote.title}
								oninput={(event) => patchSelected({ title: event.currentTarget.value })}
							/>

							{#if openNote.kind === 'task' && openNote.progress > 0 && openNote.progress < 100}
								<span
									class="task-percent"
									transition:fade={{ duration: prefersReducedMotion.current ? 0 : 120 }}
								>
									{openNote.progress}%
								</span>
							{/if}
						</div>

						{#if openNote.kind === 'task'}
							<div class="due-row">
								<span class="due-label">
									<CalendarDays size={14} strokeWidth={1.75} aria-hidden="true" />
									Due
								</span>
								<input
									class="due-input"
									type="date"
									aria-label="Due date"
									value={openNote.due?.slice(0, 10) ?? ''}
									oninput={(event) => setDueDate(event.currentTarget.value)}
								/>
								{#if openNote.due}
									<input
										class="due-input"
										type="time"
										aria-label="Due time"
										value={openNote.due.includes('T') ? openNote.due.slice(11, 16) : ''}
										oninput={(event) => setDueTime(event.currentTarget.value)}
									/>
									<button
										type="button"
										class="due-clear"
										aria-label="Clear due date"
										use:tooltip={'Clear due date'}
										onclick={() => patchSelected({ due: null })}
									>
										<X size={12} strokeWidth={2} aria-hidden="true" />
									</button>
								{/if}
							</div>
						{:else if openNote.kind === 'event'}
							<div class="due-row">
								<span class="due-label">
									<CalendarDays size={14} strokeWidth={1.75} aria-hidden="true" />
									Starts
								</span>
								<input
									class="due-input"
									type="date"
									aria-label="Start date"
									value={openNote.due?.slice(0, 10) ?? ''}
									oninput={(event) => setDueDate(event.currentTarget.value)}
								/>
								{#if openNote.due}
									<input
										class="due-input"
										type="time"
										aria-label="Start time"
										value={openNote.due.includes('T') ? openNote.due.slice(11, 16) : '09:00'}
										oninput={(event) => setDueTime(event.currentTarget.value)}
									/>
									<button
										type="button"
										class="due-clear"
										aria-label="Clear start"
										use:tooltip={'Clear start'}
										onclick={() => patchSelected({ due: null, until: null })}
									>
										<X size={12} strokeWidth={2} aria-hidden="true" />
									</button>
								{/if}
							</div>

							<div class="due-row">
								<span class="due-label">
									<CalendarClock size={14} strokeWidth={1.75} aria-hidden="true" />
									Ends
								</span>
								<input
									class="due-input"
									type="date"
									aria-label="End date"
									value={openNote.until?.slice(0, 10) ?? ''}
									oninput={(event) => setEndDate(event.currentTarget.value)}
								/>
								{#if openNote.until}
									<input
										class="due-input"
										type="time"
										aria-label="End time"
										value={openNote.until.includes('T') ? openNote.until.slice(11, 16) : ''}
										oninput={(event) => setEndTime(event.currentTarget.value)}
									/>
									<button
										type="button"
										class="due-clear"
										aria-label="Clear end"
										use:tooltip={'Clear end'}
										onclick={() => patchSelected({ until: null })}
									>
										<X size={12} strokeWidth={2} aria-hidden="true" />
									</button>
								{/if}
							</div>

							<div class="meta-row">
								<span class="due-label">Color</span>
								<div class="swatches">
									{#each EVENT_COLORS as color (color.id)}
										<button
											type="button"
											class="swatch"
											class:is-on={openNote.color === color.id}
											style="--swatch: {color.value}"
											aria-label={color.label}
											aria-pressed={openNote.color === color.id}
											use:tooltip={color.label}
											onclick={() => setColor(color.id)}
										></button>
									{/each}
								</div>
							</div>

							<div class="meta-row">
								<span class="due-label">
									<Bell size={14} strokeWidth={1.75} aria-hidden="true" />
									Reminders
								</span>
								<span class="soon-inline">Coming soon</span>
							</div>
						{/if}

						<MarkdownEditor
							bind:this={editorRef}
							value={openNote.body}
							{notes}
							placeholder={openNote.kind === 'note'
								? 'Start writing…'
								: openNote.kind === 'event'
									? 'Add details…'
									: 'Add a description…'}
							ariaLabel={openNote.kind === 'note'
								? 'Note body'
								: openNote.kind === 'event'
									? 'Event details'
									: 'Task description'}
							onOpenLink={(id: number) => openNoteById(id)}
							onchange={(body: string) => patchSelected({ body })}
						/>
					</div>

					<footer class="reader-foot">
						<span class="reader-words">
							{wordCount}
							{wordCount === 1 ? 'word' : 'words'}
						</span>

						<div class="reader-tags">
							{#if tagEditing}
								<input
									bind:this={tagInput}
									class="tag-input"
									type="text"
									placeholder="alpha, beta, gamma"
									aria-label="Edit tags"
									autocomplete="off"
									spellcheck="false"
									enterkeyhint="done"
									maxlength="240"
									bind:value={tagDraft}
									onkeydown={handleTagKeydown}
									onblur={handleTagBlur}
								/>
								<button
									type="button"
									class="tag-save"
									aria-label="Save tags"
									use:tooltip={'Save tags'}
									onmousedown={(event) => event.preventDefault()}
									onclick={commitTags}
								>
									<Check size={12} strokeWidth={2.6} aria-hidden="true" />
								</button>
							{:else}
								{#each readerTags as tag (tag)}
									<span class="reader-tag">
										<span>{tag}</span>
										<button
											type="button"
											class="tag-remove"
											aria-label="Remove tag {tag}"
											use:tooltip={`Remove ${tag}`}
											onclick={() => removeTag(tag)}
										>
											<X size={9} strokeWidth={2.6} aria-hidden="true" />
										</button>
									</span>
								{/each}

								<button
									type="button"
									class="tag-edit"
									aria-label="Edit tags"
									use:tooltip={'Edit tags'}
									onclick={startTagEdit}
								>
									<Pencil size={11} strokeWidth={2} aria-hidden="true" />
								</button>
							{/if}
						</div>
					</footer>
				</div>
			{:else if missingId !== null}
				<div
					class="reader-inner"
					transition:fly={{
						x: prefersReducedMotion.current ? 0 : 10,
						duration: prefersReducedMotion.current ? 0 : 170
					}}
				>
					<header class="reader-bar">
						<div class="window-controls">
							<button
								type="button"
								class="close-button"
								aria-label="Back"
								use:tooltip={'Back to the list'}
								onclick={closeNote}
							>
								<span class="close-icon">
									<X size={14} strokeWidth={2.25} aria-hidden="true" />
								</span>
								<span class="back-icon">
									<ArrowLeft size={14} strokeWidth={2.25} aria-hidden="true" />
								</span>
							</button>
						</div>

						<span class="reader-when">Not found</span>
					</header>

					<div class="reader-scroll">
						<div class="not-found">
							<span class="not-found-code">404</span>
							<h2>Not found</h2>
							<p>
								Nothing in this vault has ID {missingId}. It was deleted on a device that never
								synced it here, so it can't be restored.
							</p>
							<button type="button" class="text-button" onclick={closeNote}>
								Back to the list
							</button>
						</div>
					</div>
				</div>
			{/if}
		</section>
	</div>
</main>

<SettingsDialog
	open={settingsOpen}
	initialSection={settingsSection}
	onClose={closeSettings}
	onSectionChange={selectSettingsSection}
	onExport={exportVaultSettings}
	onImport={importVaultSettings}
/>

<DetailsDialog note={detailsNote} onClose={() => (detailsId = null)} />

<ShortcutsDialog open={shortcutsOpen} onClose={() => (shortcutsOpen = false)} />

<ConfirmDialog
	open={!!pendingConvert && pendingLosses.length > 0}
	title={pendingNote && pendingConvert
		? `Convert ${KIND_LABEL[pendingNote.kind].toLowerCase()} to ${KIND_LABEL[
				pendingConvert.kind
			].toLowerCase()}`
		: 'Convert item'}
	message="The following data will be lost:"
	items={pendingLosses}
	confirmLabel="Convert"
	onCancel={() => (pendingConvert = null)}
	onConfirm={() => {
		if (!pendingConvert) return;
		convertNote(pendingConvert.id, pendingConvert.kind);
	}}
/>

{#if progressDrag && progressHolding}
	<div
		class="progress-pop"
		style="left: {progressDrag.left}px; top: {progressDrag.top}px"
		aria-hidden="true"
		transition:fly={{
			y: prefersReducedMotion.current ? 0 : 5,
			duration: prefersReducedMotion.current ? 0 : 130
		}}
	>
		<span class="progress-readout">{progressValue}%</span>
		<div class="progress-track">
			<span class="progress-fill" style="height: {progressValue}%"></span>
			<span class="progress-tick" style="bottom: 25%"></span>
			<span class="progress-tick" style="bottom: 50%"></span>
			<span class="progress-tick" style="bottom: 75%"></span>
		</div>
	</div>
{/if}

<style>
	.page {
		display: flex;
		justify-content: center;
		height: 100dvh;
		overflow: hidden;
		padding: clamp(20px, 5vh, 48px) clamp(16px, 4vw, 40px);
		transition: padding 380ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.page.is-open {
		padding-right: 0;
		padding-left: 0;
	}

	.shell {
		position: relative;
		display: flex;
		justify-content: center;
		width: 100%;
		height: 100%;
		min-height: 0;
	}

	.list-pane {
		display: flex;
		flex: 0 0 auto;
		flex-direction: column;
		width: min(680px, 100%);
		height: 100%;
		min-width: 0;
		min-height: 0;
		border-right: 1px solid transparent;
		transition:
			width 380ms cubic-bezier(0.22, 1, 0.36, 1),
			padding 380ms cubic-bezier(0.22, 1, 0.36, 1),
			opacity 200ms ease,
			border-color 220ms ease;
	}

	.shell.is-open .list-pane {
		width: var(--list-width, 25%);
		padding-right: clamp(14px, 1.8vw, 24px);
		padding-left: clamp(16px, 2vw, 32px);
		border-right-color: var(--line);
	}

	.shell.is-resizing .list-pane,
	.shell.is-resizing .reader {
		transition: none;
	}

	.resizer {
		position: absolute;
		z-index: 35;
		top: 0;
		bottom: 0;
		left: var(--list-width, 25%);
		width: 12px;
		height: 100%;
		padding: 0;
		border: none;
		background: transparent;
		cursor: col-resize;
		touch-action: none;
		transform: translateX(-50%);
	}

	.resizer::after {
		position: absolute;
		top: 0;
		bottom: 0;
		left: calc(50% - 0.5px);
		width: 1px;
		background: transparent;
		content: '';
		transition: background-color 160ms ease;
	}

	.resizer:hover::after,
	.resizer:focus-visible::after,
	.shell.is-resizing .resizer::after {
		background: var(--text-muted);
	}

	.resizer:focus-visible {
		outline: none;
	}

	.list-header {
		display: flex;
		flex: none;
		flex-direction: column;
		gap: 10px;
		padding: 0 2px 12px;
		border-bottom: 1px solid transparent;
		transition: border-color 200ms ease;
	}

	.list-header.is-scrolled {
		border-bottom-color: var(--line);
	}

	.brand {
		display: flex;
		align-items: center;
		gap: 7px;
		color: var(--text-muted);
		font-size: 12px;
		font-weight: 600;
		letter-spacing: -0.01em;
		transition:
			filter 220ms ease,
			opacity 220ms ease;
	}

	.brand-icon {
		display: block;
		width: 16px;
		height: 16px;
	}

	.vault-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		min-height: 40px;
		transition:
			filter 220ms ease,
			opacity 220ms ease;
	}

	.vault {
		display: flex;
		align-items: center;
		gap: 4px;
		min-width: 0;
	}

	.vault h1 {
		overflow: hidden;
		font-size: calc(30px * var(--title-scale, 1));
		font-weight: 650;
		letter-spacing: -0.035em;
		line-height: 1.1;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.vault-switch {
		display: grid;
		flex: none;
		place-items: center;
		width: 24px;
		height: 24px;
		padding: 0;
		border: none;
		border-radius: 6px;
		background: transparent;
		color: var(--text-faint);
		cursor: default;
	}

	.vault-switch:hover {
		background: var(--overlay-2);
		color: var(--text-soft);
	}

	.search-field {
		position: relative;
		display: flex;
		align-items: center;
		gap: 8px;
		height: 36px;
		padding: 0 7px 0 11px;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: transparent;
		color: var(--text-faint);
		cursor: text;
		transition:
			border-color 140ms ease,
			background-color 140ms ease,
			box-shadow 140ms ease,
			color 140ms ease;
	}

	.search-field:focus-within {
		border-color: var(--line-strong);
		background: var(--overlay-2);
		box-shadow: 0 0 0 3px var(--overlay-2);
		color: var(--text-soft);
	}

	.search-field input {
		flex: 1;
		min-width: 0;
		padding: 0;
		border: none;
		outline: none;
		background: transparent;
		color: var(--text);
		font-size: 13px;
	}

	.search-field input::placeholder {
		color: var(--text-faint);
	}

	.search-field input::-webkit-search-cancel-button {
		display: none;
	}

	.search-mirror {
		position: absolute;
		visibility: hidden;
		white-space: pre;
		font-family: inherit;
		font-size: 13px;
		pointer-events: none;
	}

	.search-ghost {
		position: absolute;
		top: 50%;
		display: flex;
		align-items: center;
		gap: 5px;
		transform: translateY(-50%);
		pointer-events: none;
	}

	.search-ghost-text {
		color: var(--text-faint);
		font-size: 13px;
	}

	.search-keys {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 4px;
	}

	.search-clear {
		display: grid;
		flex: none;
		place-items: center;
		width: 22px;
		height: 22px;
		padding: 0;
		border: none;
		border-radius: 50%;
		background: transparent;
		color: var(--text-faint);
		cursor: pointer;
		transition:
			background-color 120ms ease,
			color 120ms ease;
	}

	.search-clear:hover {
		background: var(--overlay-3);
		color: var(--text);
	}

	.search-clear:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 1px;
	}

	.header-actions {
		display: flex;
		flex: none;
		align-items: center;
		gap: 2px;
		margin-left: auto;
	}

	.menu-wrap {
		position: relative;
		z-index: 45;
	}

	.menu {
		position: absolute;
		top: calc(100% + 6px);
		right: 0;
		z-index: 50;
		display: flex;
		flex-direction: column;
		min-width: 190px;
		padding: 4px;
		border: 1px solid var(--line);
		border-radius: var(--radius-control);
		background: var(--bg);
		box-shadow: var(--shadow-pop);
		transform-origin: top right;
	}

	.plus-menu {
		min-width: 210px;
	}

	.filter-menu {
		min-width: 170px;
	}

	.sync-menu {
		min-width: 258px;
		padding-bottom: 5px;
		max-height: min(70vh, 480px);
		overflow-y: auto;
	}

	.sync-group {
		padding: 2px 0 6px;
	}

	.sync-group + .sync-group {
		border-top: 1px solid var(--line);
	}

	.sync-group-label {
		display: flex;
		align-items: center;
		gap: 5px;
		margin: 0;
		padding: 4px 10px 5px;
		color: var(--text-faint);
		font-size: 10px;
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}

	.sync-group.is-offline {
		opacity: 0.72;
	}

	.sync-device {
		display: flex;
		align-items: center;
		gap: 7px;
		padding: 4px 10px;
		color: var(--text-soft);
		font-size: 12px;
	}

	.sync-device-name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.sync-version {
		flex: none;
		padding: 1px 6px;
		border-radius: 999px;
		background: rgba(124, 195, 148, 0.14);
		color: #7cc394;
		font-size: 9.5px;
		font-weight: 600;
	}

	.sync-version.is-older {
		background: rgba(230, 176, 113, 0.13);
		color: #e6b071;
	}

	.ping-button {
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		min-width: 30px;
		height: 20px;
		padding: 0 4px;
		border: 1px solid var(--line);
		border-radius: 5px;
		background: transparent;
		color: var(--text-faint);
		font-size: 9.5px;
		cursor: pointer;
		transition:
			background-color 120ms ease,
			color 120ms ease;
	}

	.ping-button:hover {
		background: var(--overlay-2);
		color: var(--text);
	}

	.ping-result {
		color: #7cc394;
		font-family: var(--editor-font);
		font-size: 9.5px;
		white-space: nowrap;
	}

	.ping-result.is-fail {
		color: #ff8f87;
	}

	.sync-dot {
		flex: none;
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--text-faint);
	}

	.sync-dot.is-live {
		background: #7cc394;
		box-shadow: 0 0 0 3px rgba(124, 195, 148, 0.12);
	}

	.sync-relay {
		margin: 0 10px 8px;
		overflow: hidden;
		color: var(--text-faint);
		font-family: var(--editor-font);
		font-size: 10px;
		line-height: 1.4;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.sync-error {
		margin: 0 10px 8px;
		color: #ff8f87;
		font-size: 10.5px;
		line-height: 1.45;
	}

	.menu-heading {
		padding: 4px 10px 6px;
		color: var(--text-faint);
		font-size: 10.5px;
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}

	.filter-menu button {
		justify-content: flex-start;
		gap: 9px;
	}

	.menu-check {
		display: grid;
		flex: none;
		place-items: center;
		width: 15px;
		height: 15px;
		border: 1px solid var(--line-strong);
		border-radius: 4px;
		color: var(--bg);
		transition:
			background-color 120ms ease,
			border-color 120ms ease;
	}

	.menu-check.is-on {
		border-color: var(--text);
		background: var(--text);
	}

	.menu button {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 8px 10px;
		border: none;
		border-radius: 6px;
		background: transparent;
		color: var(--text-soft);
		font-size: 13px;
		cursor: pointer;
		text-align: left;
	}

	.menu-item {
		display: flex;
		align-items: center;
		gap: 9px;
	}

	.menu-keys {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 4px;
	}

	.menu-meta {
		flex: none;
		color: var(--text-faint);
		font-family: var(--editor-font);
		font-size: 11px;
	}

	.menu button:hover,
	.menu button:focus-visible {
		background: var(--overlay-2);
		color: var(--text);
	}

	.menu button:disabled {
		color: var(--text-faint);
		cursor: default;
	}

	.menu button:disabled:hover {
		background: transparent;
		color: var(--text-faint);
	}

	.soon-inline {
		color: var(--text-faint);
		font-size: 11px;
		letter-spacing: 0.01em;
	}

	.event-dot {
		flex: none;
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--text-muted);
	}

	.event-dot.is-muted {
		background: var(--text-muted);
	}

	.event-dot.large {
		width: 10px;
		height: 10px;
		margin-top: 8px;
	}

	.scrim {
		position: fixed;
		inset: 0;
		z-index: 40;
	}

	.icon-button {
		display: grid;
		flex: none;
		place-items: center;
		width: 32px;
		height: 32px;
		padding: 0;
		border: none;
		border-radius: var(--radius-control);
		background: transparent;
		color: var(--text-muted);
		cursor: pointer;
		transition:
			background-color 140ms ease,
			color 140ms ease;
	}

	.icon-button:hover {
		background: var(--overlay-2);
		color: var(--text);
	}

	.icon-button:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 1px;
	}

	.icon-button.is-filtered {
		background: var(--overlay-2);
		color: var(--text);
	}

	.icon-button.is-synced {
		color: #7cc394;
	}

	.icon-button.is-sync-error {
		color: #ff8f87;
	}

	.icon-button.is-syncing :global(svg) {
		animation: spin 900ms linear infinite;
	}

	.is-spinning {
		display: inline-flex;
		animation: spin 900ms linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	.frame-card {
		flex: none;
		margin-bottom: 14px;
		padding: 16px;
		border: 1px solid var(--line);
		border-radius: 14px;
		background: transparent;
		color: var(--text-soft);
		transition:
			filter 220ms ease,
			opacity 220ms ease;
	}

	.frame-head {
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--text-muted);
	}

	.frame-head h2 {
		font-size: 12.5px;
		font-weight: 600;
		letter-spacing: 0.01em;
	}

	.schedule-wrap {
		position: relative;
		display: flex;
		align-items: center;
		margin-left: -2px;
	}

	.schedule-toggle {
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		padding: 0;
		border: none;
		border-radius: 6px;
		background: transparent;
		color: var(--text-faint);
		cursor: pointer;
		transition:
			background-color 120ms ease,
			color 120ms ease;
	}

	.schedule-toggle:hover {
		background: var(--overlay-2);
		color: var(--text);
	}

	.schedule-toggle:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 1px;
	}

	.schedule-calendar {
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		margin-left: auto;
		padding: 0;
		border: none;
		border-radius: 6px;
		background: transparent;
		color: var(--text-faint);
		cursor: pointer;
		transition:
			background-color 120ms ease,
			color 120ms ease;
	}

	.schedule-calendar:hover,
	.schedule-calendar.is-active {
		background: var(--overlay-2);
		color: var(--text);
	}

	.schedule-calendar:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 1px;
	}

	.schedule-menu {
		top: calc(100% + 6px);
		right: auto;
		left: 0;
		min-width: 148px;
		transform-origin: top left;
	}

	.schedule-menu button {
		justify-content: space-between;
	}

	.frame-list {
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin: 10px -8px -4px;
		padding: 0;
		list-style: none;
	}

	.frame-task {
		display: flex;
		align-items: center;
		gap: 9px;
		width: 100%;
		padding: 8px;
		border-radius: 8px;
		transition: background-color 140ms ease;
	}

	.frame-task:hover {
		background: var(--overlay-2);
	}

	.frame-task-open {
		flex: 1;
		min-width: 0;
		padding: 0;
		border: none;
		border-radius: 4px;
		background: transparent;
		color: var(--text-soft);
		cursor: pointer;
		text-align: left;
	}

	.frame-task-open:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 2px;
	}

	.frame-task-title {
		display: block;
		overflow: hidden;
		font-size: 13px;
		line-height: 1.4;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.frame-task.is-done .frame-task-title {
		color: var(--text-faint);
		text-decoration: line-through;
	}

	.due-pill {
		flex: none;
		padding: 2px 8px;
		border: 1px solid var(--line-strong);
		border-radius: 999px;
		color: var(--text-faint);
		font-size: 10.5px;
		line-height: 1.3;
		white-space: nowrap;
	}

	.frame-empty {
		margin-top: 10px;
		color: var(--text-faint);
		font-size: 12.5px;
	}

	.list-scroll {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 12px 2px 16px;
	}

	.note-list {
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.item-row {
		position: relative;
		display: flex;
		align-items: flex-start;
		gap: 10px;
		width: 100%;
		padding: 16px 18px;
		border-radius: 12px;
		transition:
			background-color 140ms ease,
			padding 380ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.item-row:hover {
		background: var(--overlay-1);
	}

	.item-row.is-active {
		background: var(--overlay-2);
	}

	.shell.is-open .item-row {
		padding: 10px 12px;
		border-radius: 10px;
	}

	.row-open {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
		padding: 0;
		border: none;
		border-radius: 4px;
		background: transparent;
		color: inherit;
		cursor: pointer;
		text-align: left;
		transition: padding-right 190ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.item-row:hover .row-open,
	.item-row:focus-within .row-open {
		padding-right: 24px;
	}

	.row-open:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 2px;
	}

	.item-row.is-done .row-title {
		color: var(--text-faint);
		text-decoration: line-through;
	}

	.item-row.is-done .row-preview {
		color: var(--text-faint);
	}

	.row-menu-wrap {
		position: absolute;
		top: 9px;
		right: 9px;
		z-index: 45;
		opacity: 0;
		pointer-events: none;
		transform: translateX(3px);
		transition:
			opacity 140ms ease,
			transform 190ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.item-row:hover .row-menu-wrap,
	.row-menu-wrap:focus-within,
	.row-menu-wrap.is-open {
		opacity: 1;
		pointer-events: auto;
		transform: translateX(0);
	}

	.row-more {
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		padding: 0;
		border: none;
		border-radius: 6px;
		background: transparent;
		color: var(--text-muted);
		cursor: pointer;
		transition:
			background-color 120ms ease,
			color 120ms ease;
	}

	.row-more:hover {
		background: var(--overlay-3);
		color: var(--text);
	}

	.row-more:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 1px;
	}

	.row-menu {
		position: absolute;
		top: calc(100% + 4px);
		right: 0;
		z-index: 50;
		min-width: 138px;
		padding: 4px;
		border: 1px solid var(--line);
		border-radius: var(--radius-control);
		background: var(--bg);
		box-shadow: var(--shadow-pop);
		transform-origin: top right;
	}

	.row-menu button {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		padding: 8px 10px;
		border: none;
		border-radius: 6px;
		background: transparent;
		color: var(--text-soft);
		font-size: 13px;
		cursor: pointer;
		text-align: left;
		transition:
			background-color 120ms ease,
			color 120ms ease;
	}

	.row-menu button:hover,
	.row-menu button:focus-visible {
		background: var(--overlay-2);
		color: var(--text);
	}

	.row-menu button.danger:hover,
	.row-menu button.danger:focus-visible {
		background: rgba(255, 95, 87, 0.12);
		color: #ff5f57;
	}

	.row-menu .menu-back {
		margin-top: 2px;
		border-top: 1px solid var(--line);
		border-radius: 0 0 6px 6px;
		color: var(--text-faint);
		font-size: 12px;
	}

	.row-menu .menu-heading {
		margin: 0;
	}

	.row-head {
		display: flex;
		align-items: baseline;
		gap: 12px;
		min-width: 0;
	}

	.row-head.task-line {
		align-items: center;
		gap: 10px;
	}

	.row-head.task-line .row-title {
		flex: 0 1 auto;
		min-width: 0;
	}

	.row-inline {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		color: var(--text-muted);
		font-size: 13px;
		line-height: 1.4;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.row-title {
		flex: 1;
		overflow: hidden;
		color: var(--text);
		font-size: 16px;
		font-weight: 500;
		line-height: 1.4;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.row-when,
	.row-due {
		flex: none;
		max-width: 62%;
		overflow: hidden;
		color: var(--text-faint);
		font-size: 12px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.row-preview {
		overflow: hidden;
		color: var(--text-muted);
		font-size: 14px;
		line-height: 1.45;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.shell.is-open .row-title {
		font-size: 13.5px;
	}

	.shell.is-open .row-preview {
		font-size: 12px;
	}

	.list-empty {
		display: flex;
		align-items: baseline;
		gap: 8px;
		padding: 12px 14px;
		color: var(--text-muted);
		font-size: 13px;
	}

	.text-button {
		padding: 0;
		border: none;
		background: transparent;
		color: var(--text-muted);
		font-size: inherit;
		cursor: pointer;
		text-decoration: underline;
		text-decoration-color: var(--line-strong);
		text-underline-offset: 3px;
	}

	.text-button:hover {
		color: var(--text);
		text-decoration-color: currentColor;
	}

	.text-button:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 2px;
	}

	.reader {
		display: flex;
		flex: 0 0 auto;
		width: 0;
		height: 100%;
		min-width: 0;
		overflow: hidden;
		opacity: 0;
		transition:
			width 380ms cubic-bezier(0.22, 1, 0.36, 1),
			opacity 200ms ease 80ms,
			filter 220ms ease;
	}

	.shell.is-open .reader {
		width: calc(100% - var(--list-width, 25%));
		opacity: 1;
	}

	.reader-inner {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		padding: 0 clamp(16px, 2.5vw, 40px) 0 clamp(24px, 3.6vw, 64px);
	}

	.reader-bar {
		display: flex;
		flex: none;
		align-items: center;
		gap: 10px;
		height: 48px;
	}

	.window-controls {
		display: flex;
		flex: none;
		align-items: center;
		gap: 6px;
		margin-left: -4px;
	}

	.close-button {
		display: grid;
		flex: none;
		place-items: center;
		width: 22px;
		height: 22px;
		padding: 0;
		border: none;
		border-radius: 50%;
		background: transparent;
		color: var(--text-muted);
		cursor: pointer;
		transition:
			background-color 120ms ease,
			color 120ms ease,
			transform 160ms ease;
	}

	.close-button:hover {
		background: #ff5f57;
		color: #4a0503;
	}

	.close-icon,
	.back-icon {
		display: grid;
		place-items: center;
	}

	.back-icon {
		display: none;
	}

	.fullscreen-button {
		display: grid;
		flex: none;
		place-items: center;
		width: 22px;
		height: 22px;
		padding: 0;
		border: none;
		border-radius: 50%;
		background: transparent;
		color: var(--text-muted);
		cursor: pointer;
		transition:
			background-color 120ms ease,
			color 120ms ease,
			transform 160ms ease;
	}

	.fullscreen-button:hover {
		background: #28c840;
		color: #04320a;
	}

	.close-button:active,
	.fullscreen-button:active {
		transform: scale(0.88);
	}

	.reader-menu-wrap {
		position: relative;
		display: flex;
		flex: none;
	}

	.more-button {
		display: grid;
		flex: none;
		place-items: center;
		width: 22px;
		height: 22px;
		padding: 0;
		border: none;
		border-radius: 50%;
		background: transparent;
		color: var(--text-muted);
		cursor: pointer;
		transition:
			background-color 120ms ease,
			color 120ms ease,
			transform 160ms ease;
	}

	.more-button:hover,
	.more-button.is-open {
		background: #febc2e;
		color: #3a2a00;
	}

	.more-button:active {
		transform: scale(0.88);
	}

	.more-button:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 2px;
	}

	.reader-menu {
		top: calc(100% + 8px);
		right: auto;
		left: 0;
		z-index: 60;
		min-width: 208px;
		transform-origin: top left;
	}

	.fullscreen-button:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 2px;
	}

	.close-button:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 2px;
	}

	.today-button {
		flex: none;
		height: 22px;
		margin-left: 4px;
		padding: 0 10px;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: transparent;
		color: var(--text-muted);
		font-size: 11px;
		cursor: pointer;
		transition:
			background-color 130ms ease,
			border-color 130ms ease,
			color 130ms ease,
			transform 140ms ease;
	}

	.today-button:hover {
		border-color: transparent;
		background: var(--today);
		color: #fff;
	}

	.today-button:active {
		transform: scale(0.94);
	}

	.today-button:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 2px;
	}

	.reader-when {
		color: var(--text-faint);
		font-size: 12px;
	}

	.reader-scroll {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 12px 0 32px;
	}

	.not-found {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 8px;
		max-width: 420px;
		margin-top: clamp(40px, 12vh, 120px);
	}

	.not-found-code {
		color: var(--text-faint);
		font-family: var(--editor-font);
		font-size: 12px;
		letter-spacing: 0.16em;
	}

	.not-found h2 {
		color: var(--text);
		font-size: 26px;
		font-weight: 600;
		letter-spacing: -0.02em;
	}

	.not-found p {
		color: var(--text-muted);
		font-size: 13px;
		line-height: 1.6;
	}

	.not-found .text-button {
		margin-top: 6px;
	}

	.deleted-panel {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 8px;
		max-width: 420px;
		margin-top: clamp(40px, 12vh, 120px);
	}

	.deleted-icon {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border: 1px solid var(--line);
		border-radius: 10px;
		color: #ff8f87;
	}

	.deleted-panel h2 {
		color: var(--text);
		font-size: 22px;
		font-weight: 600;
		letter-spacing: -0.02em;
	}

	.deleted-panel p {
		color: var(--text-muted);
		font-size: 13px;
		line-height: 1.6;
	}

	.deleted-panel .text-button {
		margin-top: 6px;
	}

	.title-row {
		display: flex;
		align-items: flex-start;
		gap: 10px;
	}

	.title-row .title-input {
		flex: 1;
		min-width: 0;
	}

	.task-percent {
		flex: none;
		margin-top: 8px;
		color: var(--text-faint);
		font-size: 12px;
		font-variant-numeric: tabular-nums;
	}

	.title-input {
		display: block;
		width: 100%;
		padding: 0;
		border: none;
		outline: none;
		background: transparent;
		color: var(--text);
		font-size: calc(26px * var(--reader-scale, 1));
		font-weight: 600;
		letter-spacing: -0.02em;
		line-height: 1.3;
	}

	.title-input::placeholder {
		color: var(--text-faint);
	}

	.title-input.is-done {
		color: var(--text-faint);
		text-decoration: line-through;
	}

	.due-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		margin-top: 14px;
	}

	.meta-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
		margin-top: 12px;
	}

	.swatches {
		display: flex;
		align-items: center;
		gap: 7px;
	}

	.swatch {
		width: 17px;
		height: 17px;
		padding: 0;
		border: 1px solid transparent;
		border-radius: 50%;
		background: var(--swatch);
		cursor: pointer;
		opacity: 0.55;
		transition:
			opacity 140ms ease,
			transform 140ms cubic-bezier(0.22, 1, 0.36, 1),
			box-shadow 140ms ease;
	}

	.swatch:hover {
		opacity: 0.85;
		transform: scale(1.08);
	}

	.swatch.is-on {
		opacity: 1;
		box-shadow:
			0 0 0 2px var(--bg),
			0 0 0 3px var(--text-muted);
	}

	.swatch:focus-visible {
		outline: none;
		box-shadow:
			0 0 0 2px var(--bg),
			0 0 0 3px var(--text);
	}

	.due-label {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		color: var(--text-faint);
		font-size: 12px;
	}

	.due-input {
		height: 30px;
		padding: 0 8px;
		border: 1px solid var(--line);
		border-radius: 7px;
		background: transparent;
		color: var(--text-soft);
		color-scheme: dark;
		font-size: 12px;
		transition: border-color 140ms ease;
	}

	.due-input:hover {
		border-color: var(--line-strong);
	}

	.due-input:focus-visible {
		border-color: var(--text-muted);
		outline: none;
	}

	.due-input::-webkit-calendar-picker-indicator {
		opacity: 0.55;
		cursor: pointer;
	}

	.due-clear {
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		padding: 0;
		border: none;
		border-radius: 50%;
		background: transparent;
		color: var(--text-faint);
		cursor: pointer;
		transition:
			background-color 120ms ease,
			color 120ms ease;
	}

	.due-clear:hover {
		background: var(--overlay-2);
		color: var(--text);
	}

	.reader-foot {
		display: flex;
		flex: none;
		align-items: flex-start;
		justify-content: space-between;
		gap: 16px;
		padding: 12px 0;
		color: var(--text-faint);
		font-size: 12px;
	}

	.reader-words {
		flex: none;
		margin-top: 3px;
	}

	.reader-tags {
		display: flex;
		flex: 1;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: 6px;
		min-width: 0;
	}

	.reader-tag {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 2px 4px 2px 8px;
		border: 1px solid var(--line);
		border-radius: 999px;
		color: var(--text-muted);
		font-size: 11px;
		line-height: 1.4;
		white-space: nowrap;
		transition:
			border-color 140ms ease,
			color 140ms ease;
	}

	.reader-tag:hover {
		border-color: var(--line-strong);
		color: var(--text-soft);
	}

	.tag-remove {
		display: grid;
		place-items: center;
		width: 15px;
		height: 15px;
		padding: 0;
		border: none;
		border-radius: 50%;
		background: transparent;
		color: var(--text-faint);
		cursor: pointer;
		opacity: 0;
		transition:
			opacity 130ms ease,
			background-color 130ms ease,
			color 130ms ease;
	}

	.reader-tag:hover .tag-remove,
	.reader-tag:focus-within .tag-remove {
		opacity: 1;
	}

	.tag-remove:hover {
		background: var(--overlay-3);
		color: var(--text);
	}

	.tag-remove:focus-visible {
		opacity: 1;
		outline: 1px solid var(--text-muted);
		outline-offset: 1px;
	}

	.tag-edit {
		display: grid;
		place-items: center;
		flex: none;
		width: 21px;
		height: 21px;
		padding: 0;
		border: 1px dashed var(--line-strong);
		border-radius: 50%;
		background: transparent;
		color: var(--text-faint);
		cursor: pointer;
		transition:
			border-color 140ms ease,
			background-color 140ms ease,
			color 140ms ease;
	}

	.tag-edit:hover {
		border-color: var(--text-muted);
		background: var(--overlay-1);
		color: var(--text-soft);
	}

	.tag-edit:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 2px;
	}

	.tag-save {
		display: grid;
		place-items: center;
		flex: none;
		width: 21px;
		height: 21px;
		padding: 0;
		border: 1px solid var(--line-strong);
		border-radius: 50%;
		background: var(--overlay-1);
		color: var(--text-soft);
		cursor: pointer;
		transition:
			border-color 140ms ease,
			background-color 140ms ease,
			color 140ms ease,
			transform 120ms ease;
	}

	.tag-save:hover {
		border-color: var(--text-muted);
		background: var(--overlay-3);
		color: var(--text);
	}

	.tag-save:active {
		transform: scale(0.94);
	}

	.tag-save:focus-visible {
		outline: 1px solid var(--text-muted);
		outline-offset: 2px;
	}

	.tag-input {
		flex: 1;
		min-width: 120px;
		height: 21px;
		padding: 0 8px;
		border: 1px solid var(--text-muted);
		border-radius: 999px;
		outline: none;
		background: var(--overlay-1);
		color: var(--text);
		font-size: 11px;
	}

	.tag-input::placeholder {
		color: var(--text-faint);
	}

	.progress-pop {
		position: fixed;
		z-index: 80;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		padding: 8px 6px 10px;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--bg);
		box-shadow: var(--shadow-pop);
		pointer-events: none;
	}

	.progress-readout {
		color: var(--text-soft);
		font-size: 10.5px;
		font-variant-numeric: tabular-nums;
	}

	.progress-track {
		position: relative;
		width: 8px;
		height: 96px;
		overflow: hidden;
		border-radius: 999px;
		background: var(--overlay-3);
	}

	.progress-fill {
		position: absolute;
		bottom: 0;
		left: 0;
		width: 100%;
		border-radius: 999px;
		background: var(--text);
		transition: height 60ms linear;
	}

	.progress-tick {
		position: absolute;
		left: 0;
		width: 100%;
		height: 1px;
		background: var(--bg);
	}

	.page.is-searching .brand,
	.page.is-searching .vault-row,
	.page.is-searching .reader {
		filter: blur(2px);
		opacity: 0.55;
		pointer-events: none;
	}

	@media (max-width: 700px), (hover: none) {
		.row-open {
			padding-right: 24px;
		}

		.row-menu-wrap {
			opacity: 1;
			pointer-events: auto;
			transform: none;
		}

		.tag-remove {
			opacity: 1;
		}
	}

	@media (max-width: 700px) {
		.page {
			padding: 16px 12px;
		}

		.list-pane {
			width: 100%;
		}

		.resizer {
			display: none;
		}

		.vault h1 {
			font-size: calc(24px * var(--title-scale, 1));
		}

		.shell.is-open .list-pane {
			overflow: hidden;
			width: 0;
			padding-right: 0;
			padding-left: 0;
			border-right-color: transparent;
			opacity: 0;
		}

		.shell.is-open .reader {
			width: 100%;
		}

		.fullscreen-button {
			display: none;
		}

		.close-icon {
			display: none;
		}

		.back-icon {
			display: grid;
		}

		.shell.is-open .header-actions {
			display: none;
		}

		.shell.is-open .brand {
			display: none;
		}

		.shell.is-open .search-keys {
			display: none;
		}

		.shell.is-open .list-header {
			gap: 8px;
		}

		.shell.is-open .search-field {
			gap: 6px;
			height: 32px;
			padding: 0 6px 0 8px;
		}

		.shell.is-open .vault h1 {
			font-size: 15px;
		}

		.shell.is-open .frame-card {
			padding: 10px;
		}

		.shell.is-open .frame-head h2 {
			font-size: 11px;
		}

		.shell.is-open .frame-task {
			gap: 7px;
			padding: 6px;
		}

		.shell.is-open .frame-task-title {
			font-size: 11.5px;
		}

		.shell.is-open .due-pill {
			display: none;
		}

		.shell.is-open .row-when,
		.shell.is-open .row-due,
		.shell.is-open .row-preview,
		.shell.is-open .row-inline {
			display: none;
		}

		.shell.is-open .item-row {
			padding: 8px;
		}

		.shell.is-open .row-open {
			padding-right: 20px;
		}

		.shell.is-open .row-title {
			font-size: 12.5px;
		}

		.reader-inner {
			padding: 0 4px 0 12px;
		}

		.title-input {
			font-size: calc(20px * var(--reader-scale, 1));
		}

		.reader-foot {
			font-size: 11px;
		}

		.resizer {
			display: none;
		}
	}

	.shell.is-open.is-sidebar-hidden .list-pane {
		overflow: hidden;
		width: 0;
		padding-right: 0;
		padding-left: 0;
		border-right-color: transparent;
		opacity: 0;
	}

	.shell.is-open.is-sidebar-hidden .reader {
		width: 100%;
	}
</style>
