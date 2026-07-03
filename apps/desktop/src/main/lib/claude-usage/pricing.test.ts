import { describe, expect, test } from "bun:test";
import { estimateCostUsd, getModelRate } from "./pricing";

describe("getModelRate", () => {
	test("matches by family, falls back to sonnet", () => {
		expect(getModelRate("claude-opus-4-6-20260514").output).toBe(75);
		expect(getModelRate("claude-3-5-haiku-20241022").output).toBe(4);
		expect(getModelRate("claude-sonnet-4-5").output).toBe(15);
		expect(getModelRate("some-unknown-model").output).toBe(15); // sonnet default
	});
});

describe("estimateCostUsd", () => {
	test("prices each token component per million", () => {
		// 1M input on sonnet = $3, 1M output = $15 → $18 total
		const cost = estimateCostUsd("claude-sonnet-4-5", {
			input: 1_000_000,
			output: 1_000_000,
			cacheWrite: 0,
			cacheRead: 0,
		});
		expect(cost).toBeCloseTo(18, 6);
	});

	test("zero tokens → zero cost", () => {
		expect(
			estimateCostUsd("claude-opus-4", {
				input: 0,
				output: 0,
				cacheWrite: 0,
				cacheRead: 0,
			}),
		).toBe(0);
	});
});
