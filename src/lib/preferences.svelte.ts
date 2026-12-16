export type ThemeMode = 'system' | 'light' | 'dark';
export type InterfaceFontId = 'system' | 'system-stack' | 'geist-sans';
export type EditorFontId =
	'system' | 'system-stack' | 'times-new-roman' | 'geist-sans' | 'geist-mono';
export type WeekStart = 0 | 1;

export const SYSTEM_STACK =
	"ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

export const INTERFACE_FONTS: { id: InterfaceFontId; label: string; value: string }[] = [
	{
		id: 'system',
		label: 'System',
		value: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
	},
	{ id: 'system-stack', label: SYSTEM_STACK, value: SYSTEM_STACK },
	{
		id: 'geist-sans',
		label: 'Geist Sans',
		value: "'Geist Sans', ui-sans-serif, system-ui, -apple-system, sans-serif"
	}
];

export const EDITOR_FONTS: { id: EditorFontId; label: string; value: string }[] = [
	{
		id: 'system',
		label: 'System',
		value: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
	},
	{ id: 'system-stack', label: SYSTEM_STACK, value: SYSTEM_STACK },
	{
		id: 'times-new-roman',
		label: 'Times New Roman',
		value: "'Times New Roman', Times, Georgia, serif"
	},
	{
		id: 'geist-sans',
		label: 'Geist Sans',
		value: "'Geist Sans', ui-sans-serif, system-ui, -apple-system, sans-serif"
	},
	{
		id: 'geist-mono',
		label: 'Geist Mono',
		value: "'Geist Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
	}
];

const THEME_KEY = 'kilokeep-theme-mode';
const INTERFACE_KEY = 'kilokeep-interface-font';
const EDITOR_KEY = 'kilokeep-editor-font';
const WEEK_KEY = 'kilokeep-week-start';
const READER_SCALE_KEY = 'kilokeep-reader-scale';

/** Reader text size: 100% is the default. */
export const READER_SCALE_MIN = 0.5;
export const READER_SCALE_MAX = 2.5;
export const READER_SCALE_STEP = 0.05;

function clampReaderScale(value: number): number {
	if (!Number.isFinite(value)) return 1;
	return Math.min(READER_SCALE_MAX, Math.max(READER_SCALE_MIN, Number(value.toFixed(3))));
}

function browser(): boolean {
	return typeof window !== 'undefined' && typeof document !== 'undefined';
}

function readThemeMode(): ThemeMode {
	if (!browser()) return 'system';

	try {
		const stored = localStorage.getItem(THEME_KEY);
		if (stored === 'system' || stored === 'light' || stored === 'dark') return stored;

		const legacy = localStorage.getItem('kilokeep-theme');
		if (legacy === 'light' || legacy === 'dark') return legacy;
	} catch {
		// Storage can be unavailable in private mode.
	}

	return 'system';
}

function readInterfaceFont(): InterfaceFontId {
	if (!browser()) return 'system';

	try {
		const stored = localStorage.getItem(INTERFACE_KEY);
		if (INTERFACE_FONTS.some((font) => font.id === stored)) return stored as InterfaceFontId;
	} catch {
		// Ignore storage failures.
	}

	return 'system';
}

function readEditorFont(): EditorFontId {
	if (!browser()) return 'system';

	try {
		const stored = localStorage.getItem(EDITOR_KEY);
		if (EDITOR_FONTS.some((font) => font.id === stored)) return stored as EditorFontId;
	} catch {
		// Ignore storage failures.
	}

	return 'system';
}

function readReaderScale(): number {
	if (!browser()) return 1;

	try {
		const raw = localStorage.getItem(READER_SCALE_KEY);
		const stored = raw === null || raw === '' ? Number.NaN : Number(raw);
		if (Number.isFinite(stored)) return clampReaderScale(stored);
	} catch {
		// Ignore storage failures.
	}

	return 1;
}

function readWeekStart(): WeekStart {
	if (!browser()) return 0;

	try {
		return localStorage.getItem(WEEK_KEY) === '1' ? 1 : 0;
	} catch {
		return 0;
	}
}

export const preferences = $state({
	themeMode: readThemeMode(),
	interfaceFont: readInterfaceFont(),
	editorFont: readEditorFont(),
	weekStart: readWeekStart(),
	readerScale: readReaderScale()
});

let initialized = false;
let media: MediaQueryList | null = null;

function resolvedTheme(): 'light' | 'dark' {
	if (!browser()) return 'dark';
	if (preferences.themeMode === 'system') {
		return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
	}
	return preferences.themeMode;
}

function applyTheme(): void {
	if (!browser()) return;

	const theme = resolvedTheme();
	const root = document.documentElement;
	root.dataset.theme = theme;
	document
		.querySelector('meta[name="theme-color"]')
		?.setAttribute('content', theme === 'light' ? '#f6f6f4' : '#0a0a0a');
}

function applyFonts(): void {
	if (!browser()) return;

	const root = document.documentElement;
	const interfaceFont =
		INTERFACE_FONTS.find((font) => font.id === preferences.interfaceFont) ?? INTERFACE_FONTS[0];
	const editorFont =
		EDITOR_FONTS.find((font) => font.id === preferences.editorFont) ?? EDITOR_FONTS[0];

	root.style.setProperty('--font', interfaceFont.value);
	root.style.setProperty('--editor-font', editorFont.value);
}

function persist(key: string, value: string): void {
	try {
		localStorage.setItem(key, value);
	} catch {
		// The choice still applies for this session.
	}
}

export function initPreferences(): void {
	if (initialized || !browser()) return;
	initialized = true;

	applyTheme();
	applyFonts();

	media = window.matchMedia('(prefers-color-scheme: light)');
	media.addEventListener('change', () => {
		if (preferences.themeMode === 'system') applyTheme();
	});
}

export function setThemeMode(mode: ThemeMode): void {
	preferences.themeMode = mode;
	persist(THEME_KEY, mode);
	applyTheme();
}

export function setInterfaceFont(id: InterfaceFontId): void {
	preferences.interfaceFont = id;
	persist(INTERFACE_KEY, id);
	applyFonts();
}

export function setEditorFont(id: EditorFontId): void {
	preferences.editorFont = id;
	persist(EDITOR_KEY, id);
	applyFonts();
}

export function setReaderScale(value: number): void {
	preferences.readerScale = clampReaderScale(value);
	persist(READER_SCALE_KEY, String(preferences.readerScale));
}

export function setWeekStart(value: WeekStart): void {
	preferences.weekStart = value;
	persist(WEEK_KEY, String(value));
}
