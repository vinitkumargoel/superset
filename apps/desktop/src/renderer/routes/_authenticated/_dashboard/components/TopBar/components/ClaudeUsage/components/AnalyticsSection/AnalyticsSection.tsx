import { cn } from "@superset/ui/lib/utils";
import type { ClaudeUsageAnalytics } from "shared/claude-usage";
import { formatDollars, formatTokens } from "../../utils/format";

// Brand-leaning palette; "others" always uses the muted swatch (last entry).
const MODEL_COLORS = [
	"bg-orange-500",
	"bg-orange-400",
	"bg-amber-300",
	"bg-sky-400",
	"bg-muted-foreground/50",
] as const;

function colorFor(model: string, index: number): string {
	if (model === "others") return MODEL_COLORS[MODEL_COLORS.length - 1];
	return MODEL_COLORS[Math.min(index, MODEL_COLORS.length - 2)];
}

interface AnalyticsSectionProps {
	analytics: ClaudeUsageAnalytics;
}

/** Compact estimated-usage block: today / 30-day figures, sparkline, model split. */
export function AnalyticsSection({ analytics }: AnalyticsSectionProps) {
	// Any non-"ok" status still renders a short line (never nothing) so the
	// caller's divider is never left dangling above empty space.
	if (analytics.status !== "ok") {
		return (
			<div className="mt-2 text-[11px] text-muted-foreground/70">
				{analytics.status === "empty"
					? "No recent local usage."
					: (analytics.message ?? "Estimated usage unavailable.")}
			</div>
		);
	}

	const maxDaily = Math.max(1, ...analytics.dailyTokens);

	return (
		<div className="mt-1">
			<div className="flex items-start justify-between gap-3">
				<div className="space-y-1">
					<div className="flex items-baseline gap-2 text-[11px]">
						<span className="w-12 text-muted-foreground">Today</span>
						<span className="tabular-nums font-medium text-foreground">
							{formatDollars(analytics.today.costUsd)} ·{" "}
							{formatTokens(analytics.today.tokens)}
						</span>
					</div>
					<div className="flex items-baseline gap-2 text-[11px]">
						<span className="w-12 text-muted-foreground">30 days</span>
						<span className="tabular-nums font-medium text-foreground">
							{formatDollars(analytics.last30Days.costUsd)} ·{" "}
							{formatTokens(analytics.last30Days.tokens)}
						</span>
					</div>
				</div>
				{analytics.dailyTokens.length > 0 && (
					<div
						className="flex h-6 w-[84px] items-end gap-px"
						role="img"
						aria-label="Daily tokens, last 31 days"
					>
						{analytics.dailyTokens.map((tokens, i) => (
							<div
								// biome-ignore lint/suspicious/noArrayIndexKey: fixed-order daily series
								key={i}
								className="flex-1 rounded-[1px] bg-orange-500/80"
								style={{
									height: `${Math.max(8, (tokens / maxDaily) * 100)}%`,
								}}
							/>
						))}
					</div>
				)}
			</div>

			{analytics.modelSplit.length > 0 && (
				<>
					<div className="mt-2.5 flex h-2 overflow-hidden rounded-full border border-border/60">
						{analytics.modelSplit.map((slice, i) => (
							<div
								key={slice.model}
								className={colorFor(slice.model, i)}
								style={{ width: `${slice.fraction * 100}%` }}
								title={`${slice.model} ${Math.round(slice.fraction * 100)}%`}
							/>
						))}
					</div>
					<div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
						{analytics.modelSplit.map((slice, i) => (
							<span
								key={slice.model}
								className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground"
							>
								<span
									className={cn(
										"size-2 rounded-[2px]",
										colorFor(slice.model, i),
									)}
									aria-hidden
								/>
								{slice.model} {Math.round(slice.fraction * 100)}%
							</span>
						))}
					</div>
				</>
			)}
		</div>
	);
}
