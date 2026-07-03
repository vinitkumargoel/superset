/**
 * Pure mapping of the raw `/api/oauth/usage` response into typed limit rows.
 * Kept free of any credential/network imports so it's trivially unit-testable.
 */

import type { ClaudeUsageLimit, ClaudeUsageLimitId } from "./types";

const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/** Raw shape of a single utilization window in the API response. */
export interface RawWindow {
	utilization?: unknown;
	resets_at?: unknown;
}
export interface RawExtraUsage {
	is_enabled?: unknown;
	used_credits?: unknown;
	monthly_limit?: unknown;
}
export interface RawUsageResponse {
	five_hour?: RawWindow;
	seven_day?: RawWindow;
	seven_day_sonnet?: RawWindow;
	seven_day_omelette?: RawWindow;
	extra_usage?: RawExtraUsage;
}

function toIsoOrNull(value: unknown): string | null {
	if (typeof value !== "string" || value.trim() === "") return null;
	const ms = Date.parse(value);
	if (!Number.isFinite(ms)) return null;
	return new Date(ms).toISOString();
}

function pushPercentLimit(
	limits: ClaudeUsageLimit[],
	id: ClaudeUsageLimitId,
	label: string,
	win: RawWindow | undefined,
	periodDurationMs: number,
): void {
	if (!win || typeof win.utilization !== "number") return;
	// Clamp to a sane 0–100 range; the API reports whole-number percentages.
	const used = Math.max(0, Math.min(100, win.utilization));
	limits.push({
		id,
		label,
		used,
		limit: 100,
		kind: "percent",
		resetsAt: toIsoOrNull(win.resets_at),
		periodDurationMs,
	});
}

/** Map the raw API response into typed, guarded limit rows. */
export function mapUsageResponse(data: RawUsageResponse): ClaudeUsageLimit[] {
	const limits: ClaudeUsageLimit[] = [];
	pushPercentLimit(limits, "session", "Session", data.five_hour, FIVE_HOURS_MS);
	pushPercentLimit(limits, "weekly", "Weekly", data.seven_day, SEVEN_DAYS_MS);
	pushPercentLimit(
		limits,
		"sonnet",
		"Sonnet",
		data.seven_day_sonnet,
		SEVEN_DAYS_MS,
	);
	pushPercentLimit(
		limits,
		"claude_design",
		"Claude Design",
		data.seven_day_omelette,
		SEVEN_DAYS_MS,
	);

	const extra = data.extra_usage;
	if (extra && extra.is_enabled === true) {
		const used =
			typeof extra.used_credits === "number" ? extra.used_credits : 0;
		const limit =
			typeof extra.monthly_limit === "number" ? extra.monthly_limit : 0;
		if (used > 0 || limit > 0) {
			limits.push({
				id: "extra_usage",
				label: "Extra usage",
				used,
				limit,
				kind: "dollars",
				resetsAt: null,
				periodDurationMs: null,
			});
		}
	}

	return limits;
}
