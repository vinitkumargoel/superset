/**
 * Source A — authoritative Claude subscription limits.
 *
 * Fetches `GET https://api.anthropic.com/api/oauth/usage` (the same private
 * endpoint the Claude Code CLI's `/usage` uses) with the app's existing OAuth
 * credential resolver, and maps the response into a typed snapshot.
 *
 * Ported from the installed OpenUsage Claude plugin's `probe()`:
 *  - never polls more than once per 5 minutes (renderer refetch is a 5-min
 *    interval; this is a hard floor + de-dupe),
 *  - honors HTTP 429 `Retry-After` with a backoff window and serves cache,
 *  - degrades gracefully (signed-out / unavailable) and NEVER throws to the
 *    caller so it can never break the top bar.
 *
 * Token refresh is delegated to `getCredentialsFromAnySource()` (shared
 * mastracode auth store) so we cannot desync the user's `claude` CLI login.
 */

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
	type ClaudeCredentials,
	getCredentialsFromAnySource,
} from "@superset/chat/server/desktop";
import { mapUsageResponse, type RawUsageResponse } from "./mapping";
import type { ClaudeUsageSnapshot } from "./types";

export { mapUsageResponse } from "./mapping";

const USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
const MIN_FETCH_INTERVAL_MS = 5 * 60 * 1000; // never poll more than once / 5 min
const DEFAULT_RATE_LIMIT_BACKOFF_MS = 5 * 60 * 1000; // when no Retry-After
const FETCH_TIMEOUT_MS = 10_000;

// ---- module-level throttle state (mirrors the plugin) ----
let cachedRaw: RawUsageResponse | null = null;
let cachedFetchedAtMs = 0;
let lastFetchAttemptMs = 0;
let rateLimitedUntilMs = 0;
// Whether the most recent fetch attempt failed, so cached data served inside
// the 5-minute floor is reported as "stale" (not falsely "ok").
let lastFetchFailed = false;
let lastFailureMessage: string | null = null;

/** Exposed for unit tests — resets the in-memory cache/backoff. */
export function __resetClaudeUsageState(): void {
	cachedRaw = null;
	cachedFetchedAtMs = 0;
	lastFetchAttemptMs = 0;
	rateLimitedUntilMs = 0;
	lastFetchFailed = false;
	lastFailureMessage = null;
}

/**
 * Best-effort plan label ("Max 20x") read prompt-free from the Claude config
 * file. Never touches the keychain (which could prompt). Returns null on any
 * problem.
 */
function readClaudePlanLabel(): string | null {
	try {
		const path = join(homedir(), ".claude", ".credentials.json");
		const raw = readFileSync(path, "utf-8");
		const parsed = JSON.parse(raw) as {
			claudeAiOauth?: { subscriptionType?: unknown; rateLimitTier?: unknown };
		};
		const oauth = parsed.claudeAiOauth;
		if (!oauth) return null;
		const sub =
			typeof oauth.subscriptionType === "string" ? oauth.subscriptionType : "";
		if (!sub) return null;
		const base =
			sub.charAt(0).toUpperCase() + sub.slice(1).replace(/_/g, " ").trim();
		const tier =
			typeof oauth.rateLimitTier === "string" ? oauth.rateLimitTier : "";
		const tierMatch = tier.match(/(\d+)x/);
		return tierMatch ? `${base} ${tierMatch[1]}x` : base;
	} catch {
		return null;
	}
}

function buildSnapshot(
	status: ClaudeUsageSnapshot["status"],
	extra?: Partial<ClaudeUsageSnapshot>,
): ClaudeUsageSnapshot {
	return {
		status,
		plan: readClaudePlanLabel(),
		limits: cachedRaw ? mapUsageResponse(cachedRaw) : [],
		fetchedAt: cachedFetchedAtMs
			? new Date(cachedFetchedAtMs).toISOString()
			: null,
		rateLimitedUntil:
			rateLimitedUntilMs > Date.now()
				? new Date(rateLimitedUntilMs).toISOString()
				: null,
		...extra,
	};
}

/** Record a failed fetch (for staleness tracking) and build its snapshot. */
function markFailure(
	status: ClaudeUsageSnapshot["status"],
	message: string,
): ClaudeUsageSnapshot {
	lastFetchFailed = true;
	lastFailureMessage = message;
	return buildSnapshot(status, { message });
}

function parseRetryAfterSeconds(header: string | null): number | null {
	if (!header) return null;
	const str = header.trim();
	if (!str) return null;
	const seconds = Number.parseInt(str, 10);
	if (Number.isFinite(seconds) && seconds >= 0) return seconds;
	const dateMs = Date.parse(str);
	if (Number.isFinite(dateMs)) {
		const delay = Math.ceil((dateMs - Date.now()) / 1000);
		return delay > 0 ? delay : 0;
	}
	return null;
}

async function fetchUsage(accessToken: string): Promise<Response> {
	return fetch(USAGE_URL, {
		method: "GET",
		headers: {
			Authorization: `Bearer ${accessToken.trim()}`,
			Accept: "application/json",
			"Content-Type": "application/json",
			"anthropic-beta": "oauth-2025-04-20",
			"User-Agent": "claude-code/2.1.69",
		},
		signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
	});
}

/**
 * Returns the current Claude usage snapshot. Safe to call frequently — a hard
 * 5-minute floor + 429 backoff means the network is hit at most once per
 * interval; otherwise the in-memory cache is served.
 */
export async function getClaudeUsageSnapshot(): Promise<ClaudeUsageSnapshot> {
	let credentials: ClaudeCredentials | null = null;
	try {
		credentials = await getCredentialsFromAnySource();
	} catch (error) {
		console.warn("[claude-usage] credential resolution failed:", error);
	}

	// The usage endpoint is OAuth-scoped; an API-key-only login can't use it.
	if (!credentials || credentials.kind !== "oauth" || !credentials.apiKey) {
		return buildSnapshot("signed-out");
	}

	const now = Date.now();

	// Within an active 429 backoff window — never hit the network.
	if (now < rateLimitedUntilMs) {
		return buildSnapshot(cachedRaw ? "rate-limited" : "unavailable", {
			message: "Rate limited by the usage API; showing cached data.",
		});
	}

	// Just exited a backoff window? Bypass the normal 5-minute floor so a short
	// `Retry-After` isn't swallowed by the throttle (mirrors the plugin).
	const wasRateLimited = rateLimitedUntilMs > 0;
	rateLimitedUntilMs = 0;

	// Hard 5-minute floor for EVERY call (success or failure), independent of
	// whether a fetch has ever succeeded. This is what actually enforces the
	// "poll at most once / 5 min" contract — otherwise a persistent failure
	// (offline / expired token / 5xx) plus refetch-on-focus would hammer the
	// endpoint on every window focus.
	if (
		!wasRateLimited &&
		lastFetchAttemptMs &&
		now - lastFetchAttemptMs < MIN_FETCH_INTERVAL_MS
	) {
		if (cachedRaw) {
			return lastFetchFailed
				? buildSnapshot("stale", { message: lastFailureMessage ?? undefined })
				: buildSnapshot("ok");
		}
		return buildSnapshot("unavailable", {
			message: lastFailureMessage ?? "Fetching Claude usage…",
		});
	}

	lastFetchAttemptMs = now;

	let res: Response;
	try {
		res = await fetchUsage(credentials.apiKey);
	} catch (error) {
		console.warn("[claude-usage] usage fetch failed:", error);
		return markFailure(
			cachedRaw ? "stale" : "unavailable",
			"Couldn't reach the usage API.",
		);
	}

	if (res.status === 429) {
		const retryAfter = parseRetryAfterSeconds(res.headers.get("retry-after"));
		const backoffMs =
			retryAfter !== null ? retryAfter * 1000 : DEFAULT_RATE_LIMIT_BACKOFF_MS;
		rateLimitedUntilMs = now + backoffMs;
		return markFailure(
			cachedRaw ? "rate-limited" : "unavailable",
			"Rate limited by the usage API.",
		);
	}

	if (res.status === 401 || res.status === 403) {
		return markFailure(
			"unavailable",
			"Claude session expired. Run `claude` to log in again.",
		);
	}

	if (!res.ok) {
		return markFailure(
			cachedRaw ? "stale" : "unavailable",
			`Usage API returned HTTP ${res.status}.`,
		);
	}

	let data: RawUsageResponse | null = null;
	try {
		data = (await res.json()) as RawUsageResponse;
	} catch (error) {
		console.warn("[claude-usage] usage response was not valid JSON:", error);
	}
	if (!data || typeof data !== "object") {
		return markFailure(
			cachedRaw ? "stale" : "unavailable",
			"Usage API returned an unexpected response.",
		);
	}

	cachedRaw = data;
	cachedFetchedAtMs = now;
	rateLimitedUntilMs = 0;
	lastFetchFailed = false;
	lastFailureMessage = null;
	return buildSnapshot("ok");
}
