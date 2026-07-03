import { cn } from "@superset/ui/lib/utils";
import type { ClaudeUsageLimit } from "shared/claude-usage";
import { formatDollars, formatReset, severityOf } from "../../utils/format";

const DOT_COLOR = {
	ok: "bg-emerald-500",
	warn: "bg-amber-500",
	danger: "bg-red-500",
} as const;

const BAR_COLOR = {
	ok: "bg-foreground/45",
	warn: "bg-amber-500/80",
	danger: "bg-red-500/80",
} as const;

interface LimitRowProps {
	limit: ClaudeUsageLimit;
	nowMs: number;
}

/** One dense limit block: label + reset countdown, slim meter, usage detail. */
export function LimitRow({ limit, nowMs }: LimitRowProps) {
	const isDollars = limit.kind === "dollars";
	const pct = isDollars
		? limit.limit > 0
			? Math.min(100, (limit.used / limit.limit) * 100)
			: 0
		: Math.max(0, Math.min(100, limit.used));
	const severity = severityOf(pct);

	const detail = isDollars
		? `${formatDollars(limit.used)}${limit.limit > 0 ? ` of ${formatDollars(limit.limit)}` : " spent"}`
		: `${Math.round(pct)}% used · ${Math.round(100 - pct)}% left`;

	const showReset = !isDollars && limit.resetsAt !== null;

	return (
		<div className="py-1">
			<div className="flex items-baseline justify-between gap-2">
				<span className="flex items-center gap-1.5 text-[12px] font-medium text-foreground">
					<span
						className={cn("size-1.5 rounded-full", DOT_COLOR[severity])}
						aria-hidden
					/>
					{limit.label}
				</span>
				{showReset && (
					<span className="text-[11px] tabular-nums text-muted-foreground/80">
						resets {formatReset(limit.resetsAt, nowMs)}
					</span>
				)}
			</div>
			<div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted/60">
				<div
					className={cn("h-full rounded-full", BAR_COLOR[severity])}
					style={{ width: `${pct}%` }}
					role="progressbar"
					aria-label={`${limit.label} usage`}
					aria-valuenow={Math.round(pct)}
					aria-valuemin={0}
					aria-valuemax={100}
				/>
			</div>
			<div className="mt-1 text-[11px] tabular-nums text-muted-foreground">
				{detail}
			</div>
		</div>
	);
}
