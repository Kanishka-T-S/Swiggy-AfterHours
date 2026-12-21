import type { ReactNode } from "react";
import { CalendarCheck, CalendarClock, Utensils, Wallet } from "lucide-react";

import { Card, CardContent, StatusBadge } from "@/components/ui";
import type { Subscription } from "@/types/api";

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
  walletBalance: string;
  activeSubscription: Subscription | null;
  activePlanName: string | null;
  todaysMealsCount: number;
  upcomingCollectionsCount: number;
}

export function DashboardCards({
  walletBalance,
  activeSubscription,
  activePlanName,
  todaysMealsCount,
  upcomingCollectionsCount,
}: DashboardCardsProps) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <DashboardMetricCard
        title="Available Wallet Credits"
        value={`₹${Number(walletBalance).toFixed(2)}`}
        subtitle="Internal campus meal-credit balance"
        icon={<Wallet className="h-5 w-5" aria-hidden="true" />}
        badge={<StatusBadge status="active" label="Ledger" />}
      />

      <DashboardMetricCard
        title="Active Subscription"
        value={activeSubscription ? activePlanName ?? "Active Plan" : "None"}
        subtitle={
          activeSubscription
            ? `${activeSubscription.start_date} to ${activeSubscription.end_date}`
            : "Subscribe to a flexible meal plan"
        }
        icon={<CalendarCheck className="h-5 w-5" aria-hidden="true" />}
        badge={
          activeSubscription ? (
            <StatusBadge status={activeSubscription.status} />
          ) : (
            <StatusBadge status="inactive" label="Not subscribed" />
          )
        }
      />

      <DashboardMetricCard
        title="Today's Meals"
        value={String(todaysMealsCount)}
        subtitle={
          todaysMealsCount > 0
            ? "Scheduled for today"
            : "No meals scheduled today"
        }
        icon={<Utensils className="h-5 w-5" aria-hidden="true" />}
      />

      <DashboardMetricCard
        title="Upcoming Collections"
        value={String(upcomingCollectionsCount)}
        subtitle="Pending scheduled pickups"
        icon={<CalendarClock className="h-5 w-5" aria-hidden="true" />}
      />
    </div>
  );
}
