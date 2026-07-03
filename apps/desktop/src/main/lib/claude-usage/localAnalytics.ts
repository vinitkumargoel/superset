/**
 * Source B — estimated local usage analytics.
 *
 * Parses Claude Code's local transcripts (`~/.claude/projects/**\/*.jsonl`),
 * sums per-day / per-model tokens, and prices them at API rates (see
 * `pricing.ts`). Everything here is a best-effort ESTIMATE surfaced behind an
 * off-by-default checkbox — it never touches the network and never throws.
 */

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import fg from "fast-glob";
import { estimateCostUsd, type TokenCounts } from "./pricing";
import type { ClaudeUsageAnalytics, ClaudeUsageModelSlice } from "./types";

const WINDOW_DAYS = 30; // today + previous 30 = 31 calendar days
const DAY_MS = 24 * 60 * 60 * 1000;
const MODEL_SPLIT_LIMIT = 4;
const CACHE_TTL_MS = 5 * 60 * 1000;
const MTIME_BUFFER_MS = 2 * DAY_MS; // include files touched shortly before window
// Bounds so a huge local transcript archive can never freeze the main process
// or blow up memory. Newest files are read first; the rest are skipped.
const MAX_TOTAL_SCAN_BYTES = 256 * 1024 * 1024;
const MAX_FILE_BYTES = 64 * 1024 * 1024;

/** Minimal shape of a fast-glob entry when `stats: true` is set. */
interface GlobEntry {
	path: string;
	stats?: { mtimeMs: number; size: number };
}

export interface UsageEntry {
	model: string;
	timestampMs: number;
	tokens: TokenCounts;
	/** message.id[:requestId] used to de-duplicate resumed/streamed lines. */
	dedupKey: string | null;
}

interface RawUsage {
	input_tokens?: unknown;
	output_tokens?: unknown;
	cache_creation_input_tokens?: unknown;
	cache_read_input_tokens?: unknown;
}

function num(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) && value > 0
		? value
		: 0;
}

/** Parse one JSONL line into a usage entry, or null if it carries no usage. */
export function parseUsageLine(line: string): UsageEntry | null {
	const trimmed = line.trim();
	if (!trimmed) return null;
	let obj: {
		message?: { model?: unknown; id?: unknown; usage?: RawUsage };
		timestamp?: unknown;
		requestId?: unknown;
	};
	try {
		obj = JSON.parse(trimmed);
	} catch {
		return null;
	}
	const message = obj?.message;
	const usage = message?.usage;
	if (!usage || typeof usage !== "object") return null;

	const tokens: TokenCounts = {
		input: num(usage.input_tokens),
		output: num(usage.output_tokens),
		cacheWrite: num(usage.cache_creation_input_tokens),
		cacheRead: num(usage.cache_read_input_tokens),
	};
	const total =
		tokens.input + tokens.output + tokens.cacheWrite + tokens.cacheRead;
	if (total <= 0) return null;

	const timestampMs =
		typeof obj.timestamp === "string" ? Date.parse(obj.timestamp) : Number.NaN;
	if (!Number.isFinite(timestampMs)) return null;

	const model = typeof message?.model === "string" ? message.model : "unknown";
	const id = typeof message?.id === "string" ? message.id : null;
	const requestId = typeof obj.requestId === "string" ? obj.requestId : null;
	const dedupKey = id ? `${id}:${requestId ?? ""}` : null;

	return { model, timestampMs, tokens, dedupKey };
}

/** Local (not UTC) YYYY-MM-DD key so "today" matches the user's calendar. */
function localDayKey(ms: number): string {
	const d = new Date(ms);
	const y = d.getFullYear();
	const m = `${d.getMonth() + 1}`.padStart(2, "0");
	const day = `${d.getDate()}`.padStart(2, "0");
	return `${y}-${m}-${day}`;
}

function shortModelLabel(model: string): string {
	return model
		.replace(/^claude-/, "")
		.replace(/-\d{8}$/, "")
		.replace(/-latest$/, "");
}

/**
 * Pure aggregation over already-parsed entries. Exposed for unit testing.
 * `nowMs` fixes "today" and the 31-day window so tests are deterministic.
 */
export function aggregateEntries(
	entries: UsageEntry[],
	nowMs: number,
): ClaudeUsageAnalytics {
	const todayKey = localDayKey(nowMs);
	// Window start = local midnight of (today - WINDOW_DAYS), via calendar
	// arithmetic (setDate) so DST transitions don't skew the boundary.
	const windowStart = new Date(nowMs);
	windowStart.setHours(0, 0, 0, 0);
	windowStart.setDate(windowStart.getDate() - WINDOW_DAYS);
	const windowStartMs = windowStart.getTime();

	const perDayTokens = new Map<string, number>();
	const perModelTokens = new Map<string, number>();
	let todayCost = 0;
	let todayTokens = 0;
	let windowCost = 0;
	let windowTokens = 0;

	for (const entry of entries) {
		if (entry.timestampMs < windowStartMs || entry.timestampMs > nowMs)
			continue;
		const total =
			entry.tokens.input +
			entry.tokens.output +
			entry.tokens.cacheWrite +
			entry.tokens.cacheRead;
		const cost = estimateCostUsd(entry.model, entry.tokens);
		const dayKey = localDayKey(entry.timestampMs);

		perDayTokens.set(dayKey, (perDayTokens.get(dayKey) ?? 0) + total);
		const label = shortModelLabel(entry.model);
		perModelTokens.set(label, (perModelTokens.get(label) ?? 0) + total);

		windowCost += cost;
		windowTokens += total;
		if (dayKey === todayKey) {
			todayCost += cost;
			todayTokens += total;
		}
	}

	// Build the ordered daily series (oldest → newest) across the full window
	// using calendar arithmetic so a DST day (23h/25h) isn't duplicated/skipped.
	const dailyTokens: number[] = [];
	const cursor = new Date(windowStart);
	for (let i = 0; i <= WINDOW_DAYS; i++) {
		dailyTokens.push(perDayTokens.get(localDayKey(cursor.getTime())) ?? 0);
		cursor.setDate(cursor.getDate() + 1);
	}

	// Top models by tokens, with the remainder folded into "others".
	const sortedModels = [...perModelTokens.entries()].sort(
		(a, b) => b[1] - a[1],
	);
	const top = sortedModels.slice(0, MODEL_SPLIT_LIMIT);
	const rest = sortedModels.slice(MODEL_SPLIT_LIMIT);
	const restTokens = rest.reduce((sum, [, t]) => sum + t, 0);
	const modelSplit: ClaudeUsageModelSlice[] = top.map(([model, tokens]) => ({
		model,
		tokens,
		fraction: windowTokens > 0 ? tokens / windowTokens : 0,
	}));
	if (restTokens > 0) {
		modelSplit.push({
			model: "others",
			tokens: restTokens,
			fraction: windowTokens > 0 ? restTokens / windowTokens : 0,
		});
	}

	return {
		status: windowTokens > 0 ? "ok" : "empty",
		today: { costUsd: todayCost, tokens: todayTokens },
		last30Days: { costUsd: windowCost, tokens: windowTokens },
		dailyTokens,
		modelSplit,
		updatedAt: new Date(nowMs).toISOString(),
	};
}

// ---- module-level cache (parsing all transcripts is expensive) ----
let cache: ClaudeUsageAnalytics | null = null;
let cachedAtMs = 0;

/** Exposed for unit tests. */
export function __resetClaudeAnalyticsState(): void {
	cache = null;
	cachedAtMs = 0;
}

async function readEntriesFromDisk(nowMs: number): Promise<UsageEntry[]> {
	const projectsDir = join(homedir(), ".claude", "projects");
	if (!existsSync(projectsDir)) return [];

	let files: GlobEntry[];
	try {
		// `stats: true` returns entries with mtime/size; async `fg` + `await
		// readFile` per file keep the main-process event loop responsive.
		files = (await fg("**/*.jsonl", {
			cwd: projectsDir,
			absolute: true,
			onlyFiles: true,
			suppressErrors: true,
			followSymbolicLinks: false,
			stats: true,
		})) as unknown as GlobEntry[];
	} catch {
		return [];
	}

	const cutoffMs = nowMs - (WINDOW_DAYS + 1) * DAY_MS - MTIME_BUFFER_MS;
	// Only files touched within the window, newest first, so the byte budget
	// keeps the most relevant transcripts.
	const recent = files
		.filter((f) => (f.stats?.mtimeMs ?? 0) >= cutoffMs)
		.sort((a, b) => (b.stats?.mtimeMs ?? 0) - (a.stats?.mtimeMs ?? 0));

	const seen = new Set<string>();
	const entries: UsageEntry[] = [];
	let totalBytes = 0;
	let truncated = false;
	let oversized = 0;

	for (const file of recent) {
		const size = file.stats?.size ?? 0;
		if (size > MAX_FILE_BYTES) {
			oversized++;
			continue;
		}
		if (totalBytes + size > MAX_TOTAL_SCAN_BYTES) {
			truncated = true;
			break;
		}
		totalBytes += size;
		let content: string;
		try {
			content = await readFile(file.path, "utf-8");
		} catch {
			// Ignore unreadable/locked files.
			continue;
		}
		for (const line of content.split("\n")) {
			const entry = parseUsageLine(line);
			if (!entry) continue;
			if (entry.dedupKey) {
				if (seen.has(entry.dedupKey)) continue;
				seen.add(entry.dedupKey);
			}
			entries.push(entry);
		}
	}

	if (truncated || oversized > 0) {
		console.warn(
			`[claude-usage] analytics scan capped at ${Math.round(
				MAX_TOTAL_SCAN_BYTES / (1024 * 1024),
			)}MB (${oversized} oversize file(s) skipped); estimate may undercount.`,
		);
	}

	return entries;
}

/**
 * Returns estimated usage analytics, cached for a few minutes. Never throws.
 */
export async function getClaudeUsageAnalytics(): Promise<ClaudeUsageAnalytics> {
	const now = Date.now();
	if (cache && now - cachedAtMs < CACHE_TTL_MS) return cache;

	try {
		const entries = await readEntriesFromDisk(now);
		const result = aggregateEntries(entries, now);
		cache = result;
		cachedAtMs = now;
		return result;
	} catch (error) {
		console.warn("[claude-usage] analytics computation failed:", error);
		return {
			status: "unavailable",
			today: { costUsd: 0, tokens: 0 },
			last30Days: { costUsd: 0, tokens: 0 },
			dailyTokens: [],
			modelSplit: [],
			updatedAt: null,
			message: "Couldn't read local Claude logs.",
		};
	}
}
