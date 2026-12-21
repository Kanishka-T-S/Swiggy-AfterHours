"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  CalendarCheck,
  CheckCircle2,
  QrCode,
  RefreshCw,
  Star,
  Store,
  TrendingUp,
  UtensilsCrossed,
} from "lucide-react";

import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  StatusBadge,
} from "@/components/ui";
import { VendorShell } from "@/components/vendor/vendor-shell";
import { VendorProtectedRoute } from "@/features/vendor-auth/vendor-protected-route";
import { useVendorAuth } from "@/hooks/use-vendor-auth";
import { ApiError } from "@/lib/api-client";
import { vendorService } from "@/services/vendor-service";
import type { VendorDashboardSummaryResponse } from "@/types/api";

function VendorDashboardContent() {
  const { vendor, accessToken } = useVendorAuth();

  const [summary, setSummary] =
    useState<VendorDashboardSummaryResponse | null>(null);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    async function loadSummary() {
      try {
        const data = await vendorService.getDashboardSummary(
          accessToken ?? "",
          {
            from_date: fromDate || undefined,
            to_date: toDate || undefined,
          }
        );
        if (!active) return;
        setSummary(data);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load vendor dashboard analytics."
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadSummary();
    return () => {
      active = false;
    };
  }, [accessToken, fromDate, toDate, reloadTick]);

  if (loading) {
    return <LoadingState message="Loading vendor analytics..." />;
  }

  if (error || !summary) {
    return (
      <ErrorState
        title="Could not load vendor dashboard"
        message={error ?? "No dashboard data returned."}
        onRetry={retryLoad}
      />
    );
  }

  const rateDenominator = summary.total_collected + summary.total_missed;
  const collectionRate =
    rateDenominator > 0
      ? Math.round((summary.total_collected / rateDenominator) * 100)
      : null;

  return (
    <div className="space-y-6">
      <Card className="border-orange-200/80">
        <CardHeader className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <StatusBadge
                status={vendor?.is_active ? "active" : "inactive"}
                label={vendor?.is_active ? "Active Kitchen" : "Inactive"}
              />
              <span className="text-xs text-stone-500">
                {vendor?.food_category}
              </span>
            </div>
            <CardTitle className="mt-2 text-2xl">
              {summary.vendor_name}
            </CardTitle>
            <CardDescription>
              Contact: {vendor?.contact_person} &middot; {vendor?.email}
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <Input
              label="From"
              type="date"
              value={fromDate}
              onChange={(e) => {
                setLoading(true);
                setFromDate(e.target.value);
              }}
              className="w-38"
            />
            <Input
              label="To"
              type="date"
              value={toDate}
              onChange={(e) => {
                setLoading(true);
                setToDate(e.target.value);
              }}
              className="w-38"
            />
            {(fromDate || toDate) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setLoading(true);
                  setFromDate("");
                  setToDate("");
                }}
              >
                Clear
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={retryLoad}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              Refresh
            </Button>
            <Link href="/vendor/qr-scan">
              <Button
                variant="primary"
                size="sm"
                leftIcon={<QrCode className="h-3.5 w-3.5" />}
              >
                Scan QR
              </Button>
            </Link>
          </div>
        </CardHeader>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-stone-500">
              Menu Availability
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {summary.available_menu_items} / {summary.total_menu_items}
            </p>
            <p className="mt-1 text-xs text-stone-500">
              Available / Total menu items
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
              <CalendarCheck className="h-5 w-5" />
            </div>
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-stone-500">
              Today&apos;s Pickups
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {summary.today_collected} /{" "}
              {summary.today_scheduled + summary.today_collected}
            </p>
            <p className="mt-1 text-xs text-stone-500">
              {summary.today_collected} collected &middot;{" "}
              {summary.today_scheduled} pending today
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-stone-500">
              Range Schedules
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {summary.total_collected} collected
            </p>
            <p className="mt-1 text-xs text-stone-500">
              Pending: {summary.total_scheduled} &middot; Cancelled:{" "}
              {summary.total_cancelled}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <TrendingUp className="h-5 w-5" />
            </div>
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-stone-500">
              Collection Rate
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {collectionRate !== null ? `${collectionRate}%` : "N/A"}
            </p>
            <p className="mt-1 text-xs text-stone-500">
              Collected / (Collected + Missed), {summary.total_missed} missed
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-brand" />
              Meal Performance
            </CardTitle>
            <CardDescription>
              Scheduled and collected counts per menu item
            </CardDescription>
          </CardHeader>
          <CardContent>
            {summary.meal_performance.length === 0 ? (
              <EmptyState
                title="No meal performance data"
                description="Add meals and receive subscriptions to view per-meal performance."
                icon={<UtensilsCrossed className="h-6 w-6" />}
              />
            ) : (
              <ul className="space-y-3">
                {summary.meal_performance.map((item) => {
                  const total =
                    item.scheduled_count +
                    item.collected_count +
                    item.cancelled_count +
                    item.missed_count;
                  const collectedPct =
                    total > 0
                      ? Math.round((item.collected_count / total) * 100)
                      : 0;
                  return (
                    <li
                      key={item.meal_id}
                      className="rounded-xl border border-border p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-foreground">
                            {item.meal_name}
                          </span>
                          <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] capitalize text-stone-700">
                            {item.meal_type}
                          </span>
                        </div>
                        <StatusBadge
                          status={item.is_available ? "active" : "inactive"}
                          label={
                            item.is_available ? "Available" : "Unavailable"
                          }
                        />
                      </div>
                      <div className="flex flex-wrap gap-3 text-xs text-stone-600">
                        <span>Scheduled: {item.scheduled_count}</span>
                        <span className="text-emerald-700 font-medium">
                          Collected: {item.collected_count}
                        </span>
                        <span>Cancelled: {item.cancelled_count}</span>
                        {item.missed_count > 0 && (
                          <span className="text-red-600">
                            Missed: {item.missed_count}
                          </span>
                        )}
                      </div>
                      <div className="h-2 w-full rounded-full bg-surface-muted overflow-hidden">
                        <div
                          className="h-full bg-emerald-600"
                          style={{ width: `${collectedPct}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Star className="h-4 w-4 text-amber-500" />
                Feedback &amp; Ratings
              </CardTitle>
              <CardDescription>
                {summary.average_rating !== null
                  ? `Average ${summary.average_rating} / 5 across ${summary.feedback_count} reviews`
                  : "No student ratings submitted yet"}
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              {[5, 4, 3, 2, 1].map((stars) => {
                const count = summary.rating_distribution[String(stars)] ?? 0;
                const pct =
                  summary.feedback_count > 0
                    ? Math.round((count / summary.feedback_count) * 100)
                    : 0;
                return (
                  <div key={stars} className="flex items-center gap-3 text-xs">
                    <span className="w-10 font-medium text-stone-700">
                      {stars} ★
                    </span>
                    <div className="flex-1 h-2 rounded-full bg-surface-muted overflow-hidden">
                      <div
                        className="h-full bg-amber-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-12 text-right text-stone-500">
                      {count}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="pt-3 border-t border-border">
              <p className="text-xs font-semibold uppercase tracking-wider text-stone-500 mb-3">
                Recent Feedback
              </p>
              {summary.recent_feedback.length === 0 ? (
                <p className="text-xs text-stone-500">
                  No recent feedback comments available.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {summary.recent_feedback.slice(0, 5).map((fb) => (
                    <li
                      key={fb.id}
                      className="rounded-xl bg-surface-muted/70 p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-brand">
                          {fb.rating} / 5 ★
                        </span>
                        <span className="text-stone-400">
                          {new Date(fb.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      {fb.comment && (
                        <p className="text-stone-700">{fb.comment}</p>
                      )}
                      {fb.quality_issue_reported && (
                        <StatusBadge
                          status="rejected"
                          label={`Issue: ${fb.issue_category ?? "Reported"}`}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Recorded Demand Breakdown</CardTitle>
            <CardDescription>
              Historical and scheduled meal quantities by date and meal slot
            </CardDescription>
          </div>
          <Link
            href="/vendor/demand"
            className="text-xs font-semibold text-brand hover:text-brand-hover"
          >
            View full demand
          </Link>
        </CardHeader>
        <CardContent>
          {summary.upcoming_demand.length === 0 ? (
            <EmptyState
              title="No demand records in selected range"
              description="Demand slots will appear here as students subscribe to plans with your meals."
              icon={<Store className="h-6 w-6" />}
            />
          ) : (
            <ul className="divide-y divide-border">
              {summary.upcoming_demand.slice(0, 10).map((slot) => (
                <li
                  key={`${slot.scheduled_date}-${slot.meal_type}`}
                  className="py-3 first:pt-0 last:pb-0 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-sm"
                >
                  <div>
                    <span className="font-semibold text-foreground">
                      {slot.scheduled_date}
                    </span>
                    <span className="rounded-md bg-surface-muted px-2 py-0.5 text-xs font-medium capitalize text-stone-700 ml-2">
                      {slot.meal_type}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-stone-600">
                    <span>Scheduled: {slot.scheduled_quantity}</span>
                    <span className="text-emerald-700 font-medium">
                      Collected: {slot.collected_quantity}
                    </span>
                    <span className="text-stone-400">
                      Cancelled: {slot.cancelled_quantity}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function VendorDashboardPage() {
  return (
    <VendorProtectedRoute>
      <VendorShell pageTitle="Vendor Analytics & Dashboard">
        <VendorDashboardContent />
      </VendorShell>
    </VendorProtectedRoute>
  );
}
