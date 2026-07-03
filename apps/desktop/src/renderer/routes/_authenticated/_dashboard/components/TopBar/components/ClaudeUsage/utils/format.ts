import type { ClaudeUsageLimit } from "shared/claude-usage";
import type { ClaudeUsageMode } from "shared/constants";

export type UsageSeverity = "ok" | "warn" | "danger";

/** Severity band for a 0–100 utilization percentage. */
export function severityOf(pct: number): UsageSeverity {
	if (pct >= 95) return "danger";
	if (pct >= 80) return "warn";
	return "ok";
}

/** Which limit ids each preset renders. `everything` keeps whatever the API returned. */
export function filterLimitsByMode(
	limits: ClaudeUsageLimit[],
	mode: ClaudeUsageMode,
): ClaudeUsageLimit[] {
	switch (mode) {
		case "session":
			return limits.filter((l) => l.id === "session");
		case "weekly":
			return limits.filter((l) => l.id === "weekly");
		case "both":
			return limits.filter((l) => l.id === "session" || l.id === "weekly");
		default:
			return limits;
	}
}

/** Highest percent-utilization among the given limits, or null if none. */
export function worstCaseUsedPercent(
	limits: ClaudeUsageLimit[],
): number | null {
	let worst: number | null = null;
	for (const limit of limits) {
		if (limit.kind !== "percent") continue;
		worst = worst === null ? limit.used : Math.max(worst, limit.used);
	}
	return worst;
}

/**
 * Human countdown until a reset timestamp: "4h 44m", "3d 2h", "<1m", or "—".
 * Granularity coarsens as the window grows (days → hours, hours → minutes).
 */
export function formatReset(resetsAt: string | null, nowMs: number): string {
	if (!resetsAt) return "—";
	const targetMs = Date.parse(resetsAt);
	if (!Number.isFinite(targetMs)) return "—";
	const diffMs = targetMs - nowMs;
	if (diffMs <= 0) return "now";

	const totalMinutes = Math.floor(diffMs / 60_000);
	const days = Math.floor(totalMinutes / (60 * 24));
	const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
	const minutes = totalMinutes % 60;

	if (days > 0) return `${days}d ${hours}h`;
	if (hours > 0) return `${hours}h ${minutes}m`;
	if (minutes > 0) return `${minutes}m`;
	return "<1m";
}

/** Compact token count: 12 → "12", 63_000_000 → "63M", 11_000_000_000 → "11B". */
export function formatTokens(n: number): string {
	if (!Number.isFinite(n) || n <= 0) return "0";
	if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
	if (n >= 1e6) return `${Math.round(n / 1e6)}M`;
	if (n >= 1e3) return `${Math.round(n / 1e3)}K`;
	return `${Math.round(n)}`;
}

/** Compact dollars: 55.13 → "$55.13", 8400 → "$8.4k". */
export function formatDollars(n: number): string {
	if (!Number.isFinite(n) || n <= 0) return "$0";
	if (n >= 1000) return `$${(n / 1000).toFixed(1)}k`;
	return `$${n.toFixed(2)}`;
}
