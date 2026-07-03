/**
 * UI state schemas (persisted from renderer zustand stores)
 */
import {
	type ClaudeUsageMode,
	DEFAULT_CLAUDE_USAGE_MODE,
	DEFAULT_CLAUDE_USAGE_SHOW_ANALYTICS,
	DEFAULT_SHOW_CLAUDE_USAGE,
} from "shared/constants";
import type { BaseTabsState } from "shared/tabs-types";
import type { Theme } from "shared/themes";

// Re-export for convenience
export type { BaseTabsState as TabsState, Pane } from "shared/tabs-types";

export interface ThemeState {
	activeThemeId: string;
	customThemes: Theme[];
	systemLightThemeId?: string;
	systemDarkThemeId?: string;
}

/**
 * Claude usage indicator preferences.
 * Persisted here (schemaless lowdb) rather than the typed local-db `settings`
 * table so the feature needs no DB migration and stays backward-compatible
 * with older app builds sharing the same ~/.superset home dir.
 */
export interface ClaudeUsageSettingsState {
	show: boolean;
	mode: ClaudeUsageMode;
	showAnalytics: boolean;
}

/** Legacy hotkeys state shape (kept for reading old app-state.json during migration) */
interface LegacyHotkeysState {
	version: number;
	byPlatform: Record<string, Record<string, string | null>>;
}

export interface AppState {
	tabsState: BaseTabsState;
	themeState: ThemeState;
	hotkeysState: LegacyHotkeysState;
	claudeUsage: ClaudeUsageSettingsState;
}

export const defaultAppState: AppState = {
	tabsState: {
		tabs: [],
		panes: {},
		activeTabIds: {},
		focusedPaneIds: {},
		tabHistoryStacks: {},
	},
	themeState: {
		activeThemeId: "dark",
		customThemes: [],
		systemLightThemeId: "light",
		systemDarkThemeId: "dark",
	},
	hotkeysState: {
		version: 1,
		byPlatform: { darwin: {}, win32: {}, linux: {} },
	},
	claudeUsage: {
		show: DEFAULT_SHOW_CLAUDE_USAGE,
		mode: DEFAULT_CLAUDE_USAGE_MODE,
		showAnalytics: DEFAULT_CLAUDE_USAGE_SHOW_ANALYTICS,
	},
};
