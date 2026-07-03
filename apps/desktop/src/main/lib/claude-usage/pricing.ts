/**
 * Static Claude API pricing, USD per 1,000,000 tokens.
 *
 * Used only for the OPTIONAL, clearly-labelled "estimated" local analytics
 * (Source B). Exact figures drift over time and per-account discounts aren't
 * reflected — this is a best-effort estimate matched by model family, never an
 * authoritative bill. Matching falls back to Sonnet rates for unknown models.
 */

export interface ModelRate {
	/** per 1M input tokens */
	input: number;
	/** per 1M output tokens */
	output: number;
	/** per 1M cache-creation (write) input tokens */
	cacheWrite: number;
	/** per 1M cache-read input tokens */
	cacheRead: number;
}

const OPUS: ModelRate = {
	input: 15,
	output: 75,
	cacheWrite: 18.75,
	cacheRead: 1.5,
};
const SONNET: ModelRate = {
	input: 3,
	output: 15,
	cacheWrite: 3.75,
	cacheRead: 0.3,
};
const HAIKU: ModelRate = {
	input: 0.8,
	output: 4,
	cacheWrite: 1,
	cacheRead: 0.08,
};

/** Resolve a model id (e.g. "claude-opus-4-6-20260514") to a rate by family. */
export function getModelRate(model: string): ModelRate {
	const m = model.toLowerCase();
	if (m.includes("opus")) return OPUS;
	if (m.includes("haiku")) return HAIKU;
	// sonnet + unknown fall back to Sonnet rates
	return SONNET;
}

export interface TokenCounts {
	input: number;
	output: number;
	cacheWrite: number;
	cacheRead: number;
}

/** Estimated USD cost for a token bundle at the given model's rates. */
export function estimateCostUsd(model: string, tokens: TokenCounts): number {
	const rate = getModelRate(model);
	return (
		(tokens.input * rate.input +
			tokens.output * rate.output +
			tokens.cacheWrite * rate.cacheWrite +
			tokens.cacheRead * rate.cacheRead) /
		1_000_000
	);
}
