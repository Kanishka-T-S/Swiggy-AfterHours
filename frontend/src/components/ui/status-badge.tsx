import { cn } from "@/lib/cn";

type BadgeTone = "neutral" | "brand" | "success" | "warning" | "danger";

const statusToneMap: Record<string, BadgeTone> = {
  active: "success",
  collected: "success",
  credited: "success",
  completed: "success",
  approved: "success",
  succeeded: "success",
  scheduled: "brand",
  planned: "brand",
  preparing: "brand",
  dispatched: "warning",
  paused: "warning",
  pending: "warning",
  pending_payment: "warning",
  cancelled: "neutral",
  inactive: "neutral",
  expired: "neutral",
  missed: "danger",
  failed: "danger",
  rejected: "danger",
  refunded: "neutral",
};

const toneClasses: Record<BadgeTone, string> = {
  neutral: "bg-stone-100 text-stone-700 border-stone-200",
  brand: "bg-brand-soft text-orange-800 border-orange-200",
  success: "bg-emerald-50 text-emerald-700 border-emerald-200",
  warning: "bg-amber-50 text-amber-800 border-amber-200",
  danger: "bg-red-50 text-red-700 border-red-200",
};

export interface StatusBadgeProps {
  status: string;
  label?: string;
  tone?: BadgeTone;
  className?: string;
}

export function StatusBadge({
  status,
  label,
  tone,
  className,
}: StatusBadgeProps) {
  const resolvedTone = tone ?? statusToneMap[status.toLowerCase()] ?? "neutral";
  const display = label ?? status.replace(/_/g, " ");

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize",
        toneClasses[resolvedTone],
        className
      )}
    >
      {display}
    </span>
  );
}
