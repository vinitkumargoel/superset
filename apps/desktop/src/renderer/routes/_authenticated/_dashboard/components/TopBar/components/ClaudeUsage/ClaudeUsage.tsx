import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/lib/utils";
import { Popover, PopoverTrigger } from "@superset/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { DEFAULT_CLAUDE_USAGE_MODE } from "shared/constants";
import { UsageDropdown } from "./components/UsageDropdown";
import { UsageRing } from "./components/UsageRing";
import { filterLimitsByMode, worstCaseUsedPercent } from "./utils/format";

const SNAPSHOT_REFETCH_MS = 5 * 60 * 1000;

interface ClaudeUsageProps {
	className?: string;
}

/**
 * Opt-in top-bar indicator for Claude subscription usage. Renders nothing until
 * enabled in Settings and signed into Claude. Collapsed it's a ring + "%";
 * clicking opens a compact dropdown whose contents follow the chosen preset.
 */
export function ClaudeUsage({ className }: ClaudeUsageProps) {
	const [open, setOpen] = useState(false);
	const navigate = useNavigate();

	const { data: enabled } = electronTrpc.settings.getShowClaudeUsage.useQuery();
	const { data: mode } = electronTrpc.settings.getClaudeUsageMode.useQuery();
	const { data: showAnalytics } =
		electronTrpc.settings.getClaudeUsageShowAnalytics.useQuery();

	const { data: snapshot } = electronTrpc.claudeUsage.get.useQuery(undefined, {
		enabled: enabled === true,
		refetchInterval: enabled ? SNAPSHOT_REFETCH_MS : false,
		refetchOnWindowFocus: true,
	});

	if (!enabled) return null;
	// Absent when signed out (or before the first snapshot arrives) so the pill
	// never flashes an empty state.
	if (!snapshot || snapshot.status === "signed-out") return null;

	const effectiveMode = mode ?? DEFAULT_CLAUDE_USAGE_MODE;
	const visibleLimits = filterLimitsByMode(snapshot.limits, effectiveMode);
	const worst = worstCaseUsedPercent(visibleLimits);
	const pillLabel = worst === null ? "—" : `${Math.round(worst)}%`;
	const isLive = snapshot.status === "ok";

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<Tooltip delayDuration={150}>
				<TooltipTrigger asChild>
					<PopoverTrigger asChild>
						<Button
							variant="ghost"
							size="sm"
							aria-label={
								worst === null
									? "Claude usage"
									: `Claude usage, ${pillLabel} used`
							}
							className={cn(
								"no-drag h-7 gap-1.5 rounded-md border border-border/60 bg-muted/40 px-2 text-foreground hover:bg-muted",
								!isLive && "opacity-60",
								className,
							)}
						>
							{worst !== null && <UsageRing pct={worst} />}
							<span className="text-xs font-medium tabular-nums">
								{pillLabel}
							</span>
						</Button>
					</PopoverTrigger>
				</TooltipTrigger>
				<TooltipContent side="bottom" sideOffset={6} showArrow={false}>
					Claude usage
				</TooltipContent>
			</Tooltip>

			{open && (
				<UsageDropdown
					snapshot={snapshot}
					mode={effectiveMode}
					showAnalytics={showAnalytics === true}
					onNavigateSettings={() => {
						setOpen(false);
						void navigate({ to: "/settings/behavior" });
					}}
				/>
			)}
		</Popover>
	);
}
