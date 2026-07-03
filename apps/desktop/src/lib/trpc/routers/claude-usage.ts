import {
	getClaudeUsageAnalytics,
	getClaudeUsageSnapshot,
} from "main/lib/claude-usage";
import { publicProcedure, router } from "..";

export const createClaudeUsageRouter = () => {
	return router({
		// Authoritative subscription limits (Source A). Never throws; returns a
		// status of "signed-out" / "unavailable" / "rate-limited" when it can't
		// serve fresh data.
		get: publicProcedure.query(async () => {
			return getClaudeUsageSnapshot();
		}),

		// Estimated local usage analytics (Source B). Off by default in the UI;
		// only queried when the user enables the analytics checkbox.
		analytics: publicProcedure.query(async () => {
			return getClaudeUsageAnalytics();
		}),
	});
};
