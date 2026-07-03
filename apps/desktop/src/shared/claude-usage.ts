/**
 * Shared types for the Claude usage indicator, importable from both the main
 * process (service) and the renderer (UI). Kept in `shared/` so the renderer
 * never has to import main-only modules.
 *
 * Two data sources:
 *  - Source A (live): GET https://api.anthropic.com/api/oauth/usage —
 *    authoritative subscription limits.
 *  - Source B (analytics, estimated): local ~/.claude/projects/**\/*.jsonl
 *    priced at API rates.
 *
 * All shapes are plain JSON (numbers/strings/booleans/arrays) so they serialize
 * cleanly over trpc-electron IPC. Timestamps are ISO strings.
 */

export type ClaudeUsageLimitId =
	| "session"
	| "weekly"
	| "sonnet"
	| "claude_design"
	| "extra_usage";

export interface ClaudeUsageLimit {
	/** Stable identifier used for preset filtering + React keys. */
	id: ClaudeUsageLimitId;
	/** Human label ("Session", "Weekly", "Sonnet", …). */
	label: string;
	/** Amount consumed: a percentage (0–100) for `percent`, dollars for `dollars`. */
	used: number;
	/** The ceiling: 100 for `percent`, the dollar limit for `dollars`. */
	limit: number;
	kind: "percent" | "dollars";
	/** ISO timestamp when this window resets, or null when not applicable. */
	resetsAt: string | null;
	/** Length of the rolling window in ms (5h / 7d), or null. */
	periodDurationMs: number | null;
}

export type ClaudeUsageStatus =
	| "ok"
	| "stale"
	| "signed-out"
	| "unavailable"
	| "rate-limited";

export interface ClaudeUsageSnapshot {
	status: ClaudeUsageStatus;
	/** e.g. "Max 20x" — null when unknown. */
	plan: string | null;
	limits: ClaudeUsageLimit[];
	/** ISO timestamp of the data currently being served (fetch or cache). */
	fetchedAt: string | null;
	/** When rate-limited, the ISO time the backoff window ends. */
	rateLimitedUntil: string | null;
	/** Optional human-readable detail for `unavailable`/`rate-limited`. */
	message?: string;
}

export interface ClaudeUsageModelSlice {
	model: string;
	tokens: number;
	/** 0–1 share of total tokens across the analytics window. */
	fraction: number;
}

export type ClaudeUsageAnalyticsStatus = "ok" | "unavailable" | "empty";

export interface ClaudeUsageAnalytics {
	status: ClaudeUsageAnalyticsStatus;
	today: { costUsd: number; tokens: number };
	last30Days: { costUsd: number; tokens: number };
	/** Daily token totals, oldest → newest, for the sparkline. */
	dailyTokens: number[];
	/** Top models by tokens + an aggregated "others" slice. */
	modelSplit: ClaudeUsageModelSlice[];
	updatedAt: string | null;
	message?: string;
}
