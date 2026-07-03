import { describe, expect, test } from "bun:test";
import {
	aggregateEntries,
	parseUsageLine,
	type UsageEntry,
} from "./localAnalytics";

const DAY_MS = 24 * 60 * 60 * 1000;

function entry(model: string, timestampMs: number, total: number): UsageEntry {
	return {
		model,
		timestampMs,
		tokens: { input: total, output: 0, cacheWrite: 0, cacheRead: 0 },
		dedupKey: null,
	};
}

describe("parseUsageLine", () => {
	test("extracts model, timestamp and tokens", () => {
		const line = JSON.stringify({
			timestamp: "2026-07-04T10:00:00Z",
			requestId: "req_1",
			message: {
				id: "msg_1",
				model: "claude-opus-4-6-20260514",
				usage: {
					input_tokens: 100,
					output_tokens: 50,
					cache_creation_input_tokens: 10,
					cache_read_input_tokens: 5,
				},
			},
		});
		const parsed = parseUsageLine(line);
		expect(parsed).not.toBeNull();
		expect(parsed?.model).toBe("claude-opus-4-6-20260514");
		expect(parsed?.tokens).toEqual({
			input: 100,
			output: 50,
			cacheWrite: 10,
			cacheRead: 5,
		});
		expect(parsed?.dedupKey).toBe("msg_1:req_1");
	});

	test("returns null for lines with no usage, blank lines and malformed JSON", () => {
		expect(parseUsageLine("")).toBeNull();
		expect(parseUsageLine("{not json")).toBeNull();
		expect(parseUsageLine(JSON.stringify({ type: "user" }))).toBeNull();
		expect(
			parseUsageLine(
				JSON.stringify({
					timestamp: "2026-07-04T10:00:00Z",
					message: { usage: { input_tokens: 0, output_tokens: 0 } },
				}),
			),
		).toBeNull();
	});
});

describe("aggregateEntries", () => {
	const now = Date.parse("2026-07-04T12:00:00Z");

	test("splits today vs the 31-day window and excludes older entries", () => {
		const result = aggregateEntries(
			[
				entry("claude-sonnet-4-5", now, 1000), // today
				entry("claude-sonnet-4-5", now - 5 * DAY_MS, 2000), // in window
				entry("claude-opus-4-6", now - 40 * DAY_MS, 9999), // excluded
			],
			now,
		);
		expect(result.status).toBe("ok");
		expect(result.today.tokens).toBe(1000);
		expect(result.last30Days.tokens).toBe(3000); // 1000 + 2000, not the old one
		expect(result.dailyTokens).toHaveLength(31);
	});

	test("empty input yields empty status", () => {
		const result = aggregateEntries([], now);
		expect(result.status).toBe("empty");
		expect(result.last30Days.tokens).toBe(0);
	});

	test("model split fractions sum to ~1 and collapse to top-N + others", () => {
		const entries: UsageEntry[] = [
			entry("claude-opus-4-6", now, 60),
			entry("claude-sonnet-4-5", now, 20),
			entry("claude-3-5-haiku", now, 10),
			entry("model-e", now, 5),
			entry("model-f", now, 3),
			entry("model-g", now, 2),
		];
		const result = aggregateEntries(entries, now);
		// 6 distinct models → 4 top + "others"
		expect(result.modelSplit).toHaveLength(5);
		expect(result.modelSplit.at(-1)?.model).toBe("others");
		const sum = result.modelSplit.reduce((s, m) => s + m.fraction, 0);
		expect(sum).toBeCloseTo(1, 6);
	});
});
