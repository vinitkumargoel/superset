import { describe, expect, test } from "bun:test";
import { mapUsageResponse } from "./mapping";

describe("mapUsageResponse", () => {
	test("maps the five known windows with labels, periods and reset times", () => {
		const limits = mapUsageResponse({
			five_hour: { utilization: 0, resets_at: "2026-07-04T00:29:59Z" },
			seven_day: { utilization: 51, resets_at: "2026-07-04T00:59:59Z" },
			seven_day_sonnet: { utilization: 23, resets_at: "2026-07-07T00:00:00Z" },
			seven_day_omelette: { utilization: 5, resets_at: "2026-07-07T00:00:00Z" },
			extra_usage: { is_enabled: true, used_credits: 12, monthly_limit: 50 },
		});
		const byId = Object.fromEntries(limits.map((l) => [l.id, l]));

		expect(byId.session.label).toBe("Session");
		expect(byId.session.used).toBe(0);
		expect(byId.session.periodDurationMs).toBe(5 * 60 * 60 * 1000);
		expect(byId.session.resetsAt).toBe("2026-07-04T00:29:59.000Z");

		expect(byId.weekly.used).toBe(51);
		expect(byId.weekly.periodDurationMs).toBe(7 * 24 * 60 * 60 * 1000);

		expect(byId.sonnet.label).toBe("Sonnet");
		expect(byId.claude_design.label).toBe("Claude Design");

		expect(byId.extra_usage.kind).toBe("dollars");
		expect(byId.extra_usage.used).toBe(12);
		expect(byId.extra_usage.limit).toBe(50);
	});

	test("skips windows missing a numeric utilization", () => {
		const limits = mapUsageResponse({
			five_hour: { utilization: 40, resets_at: "2026-07-04T00:29:59Z" },
			seven_day: { resets_at: "2026-07-04T00:59:59Z" }, // no utilization → skipped
		});
		expect(limits.map((l) => l.id)).toEqual(["session"]);
	});

	test("clamps utilization into 0–100", () => {
		const limits = mapUsageResponse({
			five_hour: { utilization: 130, resets_at: null },
			seven_day: { utilization: -5, resets_at: null },
		});
		expect(limits[0].used).toBe(100);
		expect(limits[1].used).toBe(0);
	});

	test("omits extra_usage when disabled or empty", () => {
		expect(
			mapUsageResponse({
				extra_usage: { is_enabled: false, used_credits: 10, monthly_limit: 50 },
			}),
		).toHaveLength(0);
		expect(
			mapUsageResponse({
				extra_usage: { is_enabled: true, used_credits: 0, monthly_limit: 0 },
			}),
		).toHaveLength(0);
	});

	test("invalid reset timestamps become null", () => {
		const limits = mapUsageResponse({
			five_hour: { utilization: 10, resets_at: "not-a-date" },
		});
		expect(limits[0].resetsAt).toBeNull();
	});
});
