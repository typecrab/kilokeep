/** Settings pages, shared by the dialog and the URL hash. */
export const SETTINGS_SECTIONS = ['appearance', 'general', 'vault', 'sync'] as const;

/** Used when the URL just says `#settings`. */
export const DEFAULT_SETTINGS_SECTION: SettingsSection = SETTINGS_SECTIONS[0];

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export function isSettingsSection(value: string): value is SettingsSection {
	return (SETTINGS_SECTIONS as readonly string[]).includes(value);
}
