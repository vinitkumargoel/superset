import { cn } from "@superset/ui/lib/utils";
import { severityOf } from "../../utils/format";

const SEVERITY_TEXT = {
	ok: "text-emerald-500",
	warn: "text-amber-500",
	danger: "text-red-500",
} as const;

interface UsageRingProps {
	pct: number;
	size?: number;
	className?: string;
}

/** Tiny donut showing a 0–100 utilization, coloured by severity band. */
export function UsageRing({ pct, size = 15, className }: UsageRingProps) {
	const clamped = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
	const stroke = 2.5;
	const r = (size - stroke) / 2;
	const circumference = 2 * Math.PI * r;
	const dash = (clamped / 100) * circumference;
	const severity = severityOf(clamped);

	return (
		<svg
			width={size}
			height={size}
			viewBox={`0 0 ${size} ${size}`}
			className={cn(SEVERITY_TEXT[severity], className)}
			role="img"
			aria-label={`${Math.round(clamped)}% used`}
		>
			<circle
				cx={size / 2}
				cy={size / 2}
				r={r}
				fill="none"
				strokeWidth={stroke}
				className="stroke-current opacity-20"
			/>
			<circle
				cx={size / 2}
				cy={size / 2}
				r={r}
				fill="none"
				strokeWidth={stroke}
				strokeLinecap="round"
				className="stroke-current"
				strokeDasharray={`${dash} ${circumference - dash}`}
				transform={`rotate(-90 ${size / 2} ${size / 2})`}
			/>
		</svg>
	);
}
