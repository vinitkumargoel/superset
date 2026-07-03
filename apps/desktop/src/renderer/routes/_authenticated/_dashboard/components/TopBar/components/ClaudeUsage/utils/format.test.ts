import { describe, expect, test } from "bun:test";
import type { ClaudeUsageLimit } from "shared/claude-usage";
import {
	filterLimitsByMode,
	formatDollars,
	formatReset,
	formatTokens,
	severityOf,
	worstCaseUsedPercent,
} from "./format";

function pct(id: ClaudeUsageLimit["id"], used: number): ClaudeUsageLimit {
	return {
		id,
		label: id,
		used,
		limit: 100,
		kind: "percent",
		resetsAt: null,
		periodDurationMs: null,
	};
}

describe("severityOf", () => {
	test("bands", () => {
		expect(severityOf(0)).toBe("ok");
		expect(severityOf(79)).toBe("ok");
		expect(severityOf(80)).toBe("warn");
		expect(severityOf(94)).toBe("warn");
		expect(severityOf(95)).toBe("danger");
		expect(severityOf(100)).toBe("danger");
	});
});

describe("filterLimitsByMode", () => {
	const limits = [
		pct("session", 10),
		pct("weekly", 20),
		pct("sonnet", 30),
		pct("claude_design", 40),
	];

	test("session / weekly isolate one row", () => {
		expect(filterLimitsByMode(limits, "session").map((l) => l.id)).toEqual([
			"session",
		]);
		expect(filterLimitsByMode(limits, "weekly").map((l) => l.id)).toEqual([
			"weekly",
		]);
	});

	test("both keeps session + weekly only", () => {
		expect(filterLimitsByMode(limits, "both").map((l) => l.id)).toEqual([
			"session",
			"weekly",
		]);
	});

	test("everything keeps all", () => {
		expect(filterLimitsByMode(limits, "everything")).toHaveLength(4);
	});
});

describe("worstCaseUsedPercent", () => {
	test("max of percent limits", () => {
		expect(worstCaseUsedPercent([pct("session", 12), pct("weekly", 51)])).toBe(
			51,
		);
	});

	test("ignores dollar limits and returns null when none", () => {
		const dollars: ClaudeUsageLimit = {
			id: "extra_usage",
			label: "Extra usage",
			used: 5,
			limit: 10,
			kind: "dollars",
			resetsAt: null,
			periodDurationMs: null,
		};
		expect(worstCaseUsedPercent([dollars])).toBeNull();
	});
});

describe("formatReset", () => {
	const now = Date.parse("2026-07-04T00:00:00Z");

	test("days, hours, minutes granularity", () => {
		expect(formatReset("2026-07-07T02:00:00Z", now)).toBe("3d 2h");
		expect(formatReset("2026-07-04T04:44:00Z", now)).toBe("4h 44m");
		expect(formatReset("2026-07-04T00:07:00Z", now)).toBe("7m");
	});

	test("past / invalid / null", () => {
		expect(formatReset("2026-07-03T00:00:00Z", now)).toBe("now");
		expect(formatReset("not-a-date", now)).toBe("—");
		expect(formatReset(null, now)).toBe("—");
	});
});

describe("formatTokens", () => {
	test("scales", () => {
		expect(formatTokens(0)).toBe("0");
		expect(formatTokens(950)).toBe("950");
		expect(formatTokens(63_000_000)).toBe("63M");
		expect(formatTokens(11_000_000_000)).toBe("11.0B");
	});
});

describe("formatDollars", () => {
	test("scales", () => {
		expect(formatDollars(0)).toBe("$0");
		expect(formatDollars(55.13)).toBe("$55.13");
		expect(formatDollars(8400)).toBe("$8.4k");
	});
});
