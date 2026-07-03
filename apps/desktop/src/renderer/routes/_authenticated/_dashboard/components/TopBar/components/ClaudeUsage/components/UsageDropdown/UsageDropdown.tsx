import { cn } from "@superset/ui/lib/utils";
import { PopoverContent } from "@superset/ui/popover";
import { useEffect, useState } from "react";
import { HiOutlineCog6Tooth } from "react-icons/hi2";
import { electronTrpc } from "renderer/lib/electron-trpc";
import type { ClaudeUsageSnapshot } from "shared/claude-usage";
import type { ClaudeUsageMode } from "shared/constants";
import { filterLimitsByMode } from "../../utils/format";
import { AnalyticsSection } from "../AnalyticsSection";
import { LimitRow } from "../LimitRow";

const TICK_INTERVAL_MS = 30_000;
const ANALYTICS_REFETCH_MS = 5 * 60 * 1000;

function updatedAgo(fetchedAt: string | null, nowMs: number): string | null {
	if (!fetchedAt) return null;
	const ms = Date.parse(fetchedAt);
	if (!Number.isFinite(ms)) return null;
	const mins = Math.max(0, Math.floor((nowMs - ms) / 60_000));
	if (mins <= 0) return "just now";
	if (mins === 1) return "1m ago";
	if (mins < 60) return `${mins}m ago`;
	const hours = Math.floor(mins / 60);
	return `${hours}h ago`;
}

interface UsageDropdownProps {
	snapshot: ClaudeUsageSnapshot;
	mode: ClaudeUsageMode;
	showAnalytics: boolean;
	onNavigateSettings: () => void;
}

export function UsageDropdown({
	snapshot,
	mode,
	showAnalytics,
	onNavigateSettings,
}: UsageDropdownProps) {
	const [nowMs, setNowMs] = useState(() => Date.now());

	// Keep reset countdowns fresh while the dropdown is open.
	useEffect(() => {
		const id = setInterval(() => setNowMs(Date.now()), TICK_INTERVAL_MS);
		return () => clearInterval(id);
	}, []);

	const { data: analytics } = electronTrpc.claudeUsage.analytics.useQuery(
		undefined,
		{
			enabled: showAnalytics,
			refetchInterval: showAnalytics ? ANALYTICS_REFETCH_MS : false,
			refetchOnWindowFocus: false,
		},
	);

	const limits = filterLimitsByMode(snapshot.limits, mode);
	const isRateLimited = snapshot.status === "rate-limited";
	const isUnavailable = snapshot.status === "unavailable";
	const isStale = snapshot.status === "stale";
	const notLive = snapshot.status !== "ok";
	// Surfaced above the (possibly stale) rows so a failed refresh is never
	// silently presented as live data.
	const notice = notLive && snapshot.message ? snapshot.message : null;
	const updated = updatedAgo(snapshot.fetchedAt, nowMs);

	return (
		<PopoverContent
			align="end"
			sideOffset={6}
			className="w-[18rem] p-0 overflow-hidden"
		>
			<div className="px-3 pt-2.5 pb-2">
				<div className="flex items-center justify-between gap-2">
					<span className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
						<span className="size-2 rounded-full bg-orange-500" aria-hidden />
						Claude
					</span>
					<div className="flex items-center gap-1.5">
						{snapshot.plan && (
							<span className="rounded border border-orange-500/40 bg-orange-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-orange-500">
								{snapshot.plan}
							</span>
						)}
						<button
							type="button"
							onClick={onNavigateSettings}
							className="inline-flex size-5 items-center justify-center rounded text-muted-foreground/70 hover:text-foreground hover:bg-foreground/[0.06] transition-colors"
							aria-label="Claude usage settings"
						>
							<HiOutlineCog6Tooth className="size-3.5" />
						</button>
					</div>
				</div>

				{notice && limits.length > 0 && (
					<div className="mt-1.5 flex items-start gap-1.5 text-[10.5px] text-amber-500/90">
						<span
							className="mt-1 size-1.5 shrink-0 rounded-full bg-amber-500"
							aria-hidden
						/>
						<span>{notice}</span>
					</div>
				)}

				{limits.length > 0 ? (
					<div className="mt-1.5 divide-y divide-border/40">
						{limits.map((limit) => (
							<LimitRow key={limit.id} limit={limit} nowMs={nowMs} />
						))}
					</div>
				) : (
					<div className="mt-2 text-[11px] text-muted-foreground">
						{snapshot.message ?? "No limits reported."}
					</div>
				)}

				{/* Source B analytics is independent of Source A limits — gate only
				    on the setting + a loaded result so it isn't hidden when the
				    remote usage API has no data. */}
				{showAnalytics && analytics && (
					<>
						<div className="my-2 h-px bg-border/60" />
						<AnalyticsSection analytics={analytics} />
					</>
				)}
			</div>

			<div className="flex items-center justify-between border-t border-border/60 bg-muted/40 px-3 py-1.5 text-[10.5px] text-muted-foreground/80">
				<span className="inline-flex items-center gap-1.5">
					<span
						className={cn(
							"size-1.5 rounded-full",
							isRateLimited || isStale
								? "bg-amber-500"
								: isUnavailable
									? "bg-muted-foreground/50"
									: "bg-emerald-500",
						)}
						aria-hidden
					/>
					{isRateLimited
						? "rate limited"
						: isStale
							? "stale"
							: isUnavailable
								? "offline"
								: "live"}
					{updated ? ` · updated ${updated}` : ""}
				</span>
				<button
					type="button"
					onClick={onNavigateSettings}
					className="hover:text-foreground transition-colors"
				>
					Settings
				</button>
			</div>
		</PopoverContent>
	);
}
