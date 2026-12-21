import type { ReactNode } from "react";
import {
  AlertTriangle,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  Wallet,
} from "lucide-react";

import { Card, CardContent, StatusBadge } from "@/components/ui";

interface MetricCardProps {
  title: string;
  value: string;
  subtitle: string;
  icon: ReactNode;
  badge?: ReactNode;
}

function DashboardMetricCard({
  title,
  value,
  subtitle,
  icon,
  badge,
}: MetricCardProps) {
  return (
    <Card className="h-full">
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
            {icon}
          </div>
          {badge}
        </div>
        <p className="mt-4 text-xs font-medium uppercase tracking-wider text-stone-500">
          {title}
        </p>
        <p className="mt-1 text-2xl font-bold tracking-tight text-foreground">
          {value}
        </p>
        <p className="mt-1 text-xs text-stone-500">{subtitle}</p>
      </CardContent>
    </Card>
  );
}

export interface DashboardCardsProps {
  activeSubscriptionsCount: number;
  totalSubscriptionsCount: number;
  upcomingMealsCount: number | null;
  todaysMealsCount: number | null;
  collectedMealsCount: number | null;
  pendingPaymentsCount: number;
  attentionCount: number;
  walletBalance: string | null;
}

export function DashboardCards({
  activeSubscriptionsCount,
  totalSubscriptionsCount,
  upcomingMealsCount,
  todaysMealsCount,
  collectedMealsCount,
  pendingPaymentsCount,
  attentionCount,
  walletBalance,
}: DashboardCardsProps) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      <DashboardMetricCard
        title="Active Subscriptions"
        value={String(activeSubscriptionsCount)}
        subtitle={
          totalSubscriptionsCount > 0
            ? `${totalSubscriptionsCount} total subscription(s)`
            : "No subscriptions yet"
        }
        icon={<CalendarCheck className="h-5 w-5" aria-hidden="true" />}
        badge={
          activeSubscriptionsCount > 0 ? (
            <StatusBadge status="active" />
          ) : (
            <StatusBadge status="inactive" label="None active" />
          )
        }
      />

      <DashboardMetricCard
        title="Upcoming Meals"
        value={upcomingMealsCount !== null ? String(upcomingMealsCount) : "—"}
        subtitle={
          upcomingMealsCount !== null && todaysMealsCount !== null
            ? `${todaysMealsCount} scheduled for today (IST)`
            : "Schedules unavailable"
        }
        icon={<CalendarClock className="h-5 w-5" aria-hidden="true" />}
      />

      <DashboardMetricCard
        title="Meals Collected"
        value={collectedMealsCount !== null ? String(collectedMealsCount) : "—"}
        subtitle={
          collectedMealsCount === null
            ? "Schedules unavailable"
            : collectedMealsCount >= 200
              ? "Loaded record limit (200)"
              : "Verified QR pickups (up to 200 loaded)"
        }
        icon={<CheckCircle2 className="h-5 w-5" aria-hidden="true" />}
      />

      <DashboardMetricCard
        title="Needs Attention"
        value={String(attentionCount)}
        subtitle={
          pendingPaymentsCount > 0
            ? `${pendingPaymentsCount} pending payment`
            : "Paused, expiring, or pending"
        }
        icon={<AlertTriangle className="h-5 w-5" aria-hidden="true" />}
        badge={
          attentionCount > 0 ? (
            <StatusBadge status="paused" label="Review" />
          ) : (
            <StatusBadge status="active" label="All clear" />
          )
        }
      />

      <DashboardMetricCard
        title="Wallet Credits"
        value={
          walletBalance !== null ? `₹${Number(walletBalance).toFixed(2)}` : "—"
        }
        subtitle={
          walletBalance !== null
            ? "Internal campus meal-credit balance"
            : "Wallet unavailable right now"
        }
        icon={<Wallet className="h-5 w-5" aria-hidden="true" />}
      />
    </div>
  );
}
