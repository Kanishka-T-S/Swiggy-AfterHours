"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  CreditCard,
  Info,
  QrCode,
  RefreshCw,
  Star,
  Store,
  TrendingUp,
  Users,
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
import { addDaysIso, getTodayIstIso } from "@/lib/dates";
import { vendorService } from "@/services/vendor-service";
import type {
  VendorBusinessAnalyticsResponse,
  VendorCustomerSegment,
  VendorDashboardSummaryResponse,
} from "@/types/api";

const CUSTOMER_PAGE_SIZE = 10;

const CUSTOMER_SEGMENTS: readonly {
  value: VendorCustomerSegment;
  label: string;
}[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "expiring_3d", label: "Expiring ≤ 3d" },
  { value: "expiring_7d", label: "Expiring ≤ 7d" },
  { value: "paused", label: "Paused" },
  { value: "pending_payment", label: "Pending Payment" },
];

export function VendorDashboardContent() {
  const { vendor, accessToken } = useVendorAuth();

  const [summary, setSummary] =
    useState<VendorDashboardSummaryResponse | null>(null);
  const [analytics, setAnalytics] =
    useState<VendorBusinessAnalyticsResponse | null>(null);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [customerSegment, setCustomerSegment] =
    useState<VendorCustomerSegment>("all");
  const [customerPage, setCustomerPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const todayIst = useMemo(() => getTodayIstIso(), []);
  const last7StartIst = useMemo(() => addDaysIso(todayIst, -6), [todayIst]);
  const last30StartIst = useMemo(() => addDaysIso(todayIst, -29), [todayIst]);
  const monthStartIst = useMemo(
    () => `${todayIst.slice(0, 8)}01`,
    [todayIst]
  );

  const retryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    async function loadDashboard() {
      try {
        const [summaryData, analyticsData] = await Promise.all([
          vendorService.getDashboardSummary(accessToken ?? "", {
            from_date: fromDate || undefined,
            to_date: toDate || undefined,
          }),
          vendorService.getBusinessAnalytics(accessToken ?? "", {
            from_date: fromDate || undefined,
            to_date: toDate || undefined,
            customer_segment: customerSegment,
            customer_skip: customerPage * CUSTOMER_PAGE_SIZE,
            customer_limit: CUSTOMER_PAGE_SIZE,
          }),
        ]);
        if (!active) return;
        setSummary(summaryData);
        setAnalytics(analyticsData);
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
    void loadDashboard();
    return () => {
      active = false;
    };
  }, [
    accessToken,
    fromDate,
    toDate,
    customerSegment,
    customerPage,
    reloadTick,
  ]);

  function applyDatePreset(
    preset: "today" | "last7" | "last30" | "month" | "clear"
  ) {
    setLoading(true);
    setCustomerPage(0);
    if (preset === "today") {
      setFromDate(todayIst);
      setToDate(todayIst);
    } else if (preset === "last7") {
      setFromDate(last7StartIst);
      setToDate(todayIst);
    } else if (preset === "last30") {
      setFromDate(last30StartIst);
      setToDate(todayIst);
    } else if (preset === "month") {
      setFromDate(monthStartIst);
      setToDate(todayIst);
    } else {
      setFromDate("");
      setToDate("");
    }
  }

  if (loading) {
    return <LoadingState message="Loading vendor analytics..." />;
  }

  if (error || !summary || !analytics) {
    return (
      <ErrorState
        title="Could not load vendor dashboard"
        message={error ?? "No dashboard data returned."}
        onRetry={retryLoad}
      />
    );
  }

  const sm = analytics.subscription_metrics;
  const mpm = analytics.meal_plan_metrics;
  const cm = analytics.collection_metrics;
  const pm = analytics.payment_metrics;

  const maxTrendActivity = Math.max(
    1,
    ...sm.daily_trends.map(
      (t) => t.new_count + t.renewed_count + t.cancelled_count
    )
  );

  return (
    <div className="space-y-6">
      <Card className="border-orange-200/80">
        <CardHeader className="flex flex-col gap-4">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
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

            <div className="flex flex-wrap gap-2">
              <Link href="/vendor/demand">
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<ClipboardList className="h-3.5 w-3.5" />}
                >
                  Demand
                </Button>
              </Link>
              <Link href="/vendor/collections">
                <Button variant="outline" size="sm">
                  Collections
                </Button>
              </Link>
              <Link href="/vendor/menu">
                <Button variant="outline" size="sm">
                  Menu
                </Button>
              </Link>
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
          </div>

          <div className="flex flex-col gap-3 pt-3 border-t border-border lg:flex-row lg:items-end lg:justify-between">
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant={
                  fromDate === todayIst && toDate === todayIst
                    ? "primary"
                    : "outline"
                }
                onClick={() => applyDatePreset("today")}
              >
                Today
              </Button>
              <Button
                type="button"
                size="sm"
                variant={
                  fromDate === last7StartIst && toDate === todayIst
                    ? "primary"
                    : "outline"
                }
                onClick={() => applyDatePreset("last7")}
              >
                Last 7 Days
              </Button>
              <Button
                type="button"
                size="sm"
                variant={
                  fromDate === last30StartIst && toDate === todayIst
                    ? "primary"
                    : "outline"
                }
                onClick={() => applyDatePreset("last30")}
              >
                Last 30 Days
              </Button>
              <Button
                type="button"
                size="sm"
                variant={
                  fromDate === monthStartIst && toDate === todayIst
                    ? "primary"
                    : "outline"
                }
                onClick={() => applyDatePreset("month")}
              >
                This Month
              </Button>
              {(fromDate || toDate) && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => applyDatePreset("clear")}
                >
                  Clear
                </Button>
              )}
            </div>

            <div className="flex flex-wrap items-end gap-2">
              <Input
                label="From"
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setLoading(true);
                  setCustomerPage(0);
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
                  setCustomerPage(0);
                  setToDate(e.target.value);
                }}
                className="w-38"
              />
            </div>
          </div>
        </CardHeader>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
              <Users className="h-5 w-5" />
            </div>
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-stone-500">
              Active Subscribers
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {sm.active_subscribers}
            </p>
            <p className="mt-1 text-xs text-stone-500">
              {sm.active_subscriptions} active &middot; {sm.paused_subscriptions}{" "}
              paused &middot; {sm.expiring_in_7_days} expiring ≤ 7d
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
              <TrendingUp className="h-5 w-5" />
            </div>
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-stone-500">
              Renewal Share
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {sm.renewal_share_pct !== null
                ? `${sm.renewal_share_pct}%`
                : "N/A"}
            </p>
            <p className="mt-1 text-xs text-stone-500">
              {sm.new_subscriptions_in_period} new &middot;{" "}
              {sm.renewed_subscriptions_in_period} renewed &middot; Renewals as
              a share of new and renewed subscriptions
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <CalendarCheck className="h-5 w-5" />
            </div>
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-stone-500">
              Collection Completion
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {cm.collection_completion_pct !== null
                ? `${cm.collection_completion_pct}%`
                : "N/A"}
            </p>
            <p className="mt-1 text-xs text-stone-500">
              Based on resolved meals (collected + missed); awaiting meals are
              excluded. ({cm.collected_in_period} collected &middot;{" "}
              {cm.awaiting_collection} awaiting &middot; {cm.missed_in_period}{" "}
              missed)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-stone-500">
              Meal Plans &amp; Pickups
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {mpm.published_plans} / {mpm.total_plans} published
            </p>
            <p className="mt-1 text-xs text-stone-500">
              Today: {summary.today_collected} collected &middot;{" "}
              {summary.today_scheduled} pending
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-brand" />
              Subscription Activity Trend
            </CardTitle>
            <CardDescription>
              Daily new, renewed, and cancelled subscriptions in selected range
            </CardDescription>
          </CardHeader>
          <CardContent>
            {sm.daily_trends.length === 0 ? (
              <EmptyState
                title="No subscription activity in range"
                description="New subscriptions, renewals, and cancellations will chart here."
                icon={<BarChart3 className="h-6 w-6" />}
              />
            ) : (
              <div className="space-y-3" role="region" aria-label="Subscription trend chart">
                {sm.daily_trends.slice(-10).map((point) => {
                  const newPct = Math.round(
                    (point.new_count / maxTrendActivity) * 100
                  );
                  const renPct = Math.round(
                    (point.renewed_count / maxTrendActivity) * 100
                  );
                  const canPct = Math.round(
                    (point.cancelled_count / maxTrendActivity) * 100
                  );
                  return (
                    <div key={point.date} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between text-stone-600">
                        <span className="font-medium text-foreground">
                          {point.date}
                        </span>
                        <span>
                          New: {point.new_count} &middot; Renewed:{" "}
                          {point.renewed_count} &middot; Cancelled:{" "}
                          {point.cancelled_count}
                        </span>
                      </div>
                      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-surface-muted">
                        {point.new_count > 0 && (
                          <div
                            className="bg-brand"
                            style={{ width: `${newPct}%` }}
                            title={`New: ${point.new_count}`}
                          />
                        )}
                        {point.renewed_count > 0 && (
                          <div
                            className="bg-emerald-600"
                            style={{ width: `${renPct}%` }}
                            title={`Renewed: ${point.renewed_count}`}
                          />
                        )}
                        {point.cancelled_count > 0 && (
                          <div
                            className="bg-stone-400"
                            style={{ width: `${canPct}%` }}
                            title={`Cancelled: ${point.cancelled_count}`}
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-brand" />
              Revenue &amp; Payment Analytics
            </CardTitle>
            <CardDescription>
              Derived strictly from authoritative subscription payment records
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!pm.has_payment_records ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 space-y-2">
                <p className="font-semibold">Payment analytics unavailable</p>
                <p>{pm.unavailable_reason}</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <div className="rounded-xl bg-surface-muted p-3">
                  <p className="text-stone-500">Gross Collected (Succeeded)</p>
                  <p className="mt-1 text-lg font-bold text-foreground">
                    ₹{Number(pm.gross_collected_amount).toFixed(2)}
                  </p>
                  <p className="mt-1 text-[11px] text-stone-500">
                    Payment amounts recorded with succeeded status (not net
                    revenue or profit).
                  </p>
                </div>
                <div className="rounded-xl bg-surface-muted p-3">
                  <p className="text-stone-500">Refunded Status Total</p>
                  <p className="mt-1 text-lg font-bold text-stone-700">
                    ₹{Number(pm.refunded_amount).toFixed(2)}
                  </p>
                  <p className="mt-1 text-[11px] text-stone-500">
                    Recorded refunded-status rows ({pm.refunded_count}); not
                    subtracted from gross collected.
                  </p>
                </div>
                <p className="sm:col-span-2 text-stone-500">
                  Succeeded: {pm.succeeded_count} &middot; Pending:{" "}
                  {pm.pending_count} &middot; Failed: {pm.failed_count} &middot;{" "}
                  Refunded: {pm.refunded_count}
                </p>
              </div>
            )}

            <div className="pt-2 border-t border-border">
              <p className="text-xs font-semibold uppercase tracking-wider text-stone-500 mb-2">
                Subscription Payment Statuses
              </p>
              <div className="flex flex-wrap gap-2 text-xs">
                {Object.entries(pm.subscription_payment_status_counts).map(
                  ([key, count]) => (
                    <span
                      key={key}
                      className="rounded-lg bg-surface-muted px-2.5 py-1 text-stone-700 capitalize"
                    >
                      {key.replace(/_/g, " ")}: {count}
                    </span>
                  )
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Meal-Plan Performance</CardTitle>
            <CardDescription>
              Subscribers, renewals, and meals across your meal plans
            </CardDescription>
          </CardHeader>
          <CardContent>
            {mpm.plan_performance.length === 0 ? (
              <EmptyState
                title="No meal plans yet"
                description="Your vendor meal plans will appear here once created."
                icon={<Store className="h-6 w-6" />}
              />
            ) : (
              <ul className="space-y-3">
                {mpm.plan_performance.map((plan) => (
                  <li
                    key={plan.plan_id}
                    className="rounded-xl border border-border p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          {plan.plan_name}
                        </p>
                        <p className="text-xs text-stone-500 capitalize">
                          {plan.duration_type}
                        </p>
                      </div>
                      <StatusBadge
                        status={
                          plan.is_published && plan.is_active
                            ? "active"
                            : "inactive"
                        }
                        label={
                          plan.is_published && plan.is_active
                            ? "Published"
                            : "Unpublished"
                        }
                      />
                    </div>
                    <div className="flex flex-wrap gap-3 text-xs text-stone-600">
                      <span>
                        Active Subs: {plan.active_subscribers}
                        {plan.max_subscribers !== null
                          ? ` / ${plan.max_subscribers}`
                          : ""}
                      </span>
                      <span>Paused: {plan.paused_subscribers}</span>
                      <span>
                        Period New/Renewed: {plan.period_new_subscriptions} /{" "}
                        {plan.period_renewed_subscriptions}
                      </span>
                      <span>
                        Meals (Sched/Coll): {plan.scheduled_meals} /{" "}
                        {plan.collected_meals}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Actionable Operational Insights</CardTitle>
            <CardDescription>
              Deterministic recommendations based on live subscription &amp;
              collection metrics
            </CardDescription>
          </CardHeader>
          <CardContent>
            {analytics.operational_insights.length === 0 ? (
              <EmptyState
                title="No urgent operational alerts"
                description="Subscriptions, capacity, and collections look healthy."
                icon={<Info className="h-6 w-6" />}
              />
            ) : (
              <ul className="space-y-3">
                {analytics.operational_insights.map((insight) => (
                  <li
                    key={insight.code}
                    className={`rounded-xl border p-3.5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between ${
                      insight.severity === "warning"
                        ? "border-amber-200 bg-amber-50/70"
                        : "border-border bg-surface-muted/50"
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        {insight.severity === "warning" ? (
                          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                        ) : (
                          <Info className="h-4 w-4 text-brand shrink-0" />
                        )}
                        <span className="text-sm font-semibold text-foreground">
                          {insight.title}
                        </span>
                      </div>
                      <p className="text-xs text-stone-600">
                        {insight.description}
                      </p>
                    </div>
                    <Link href={insight.target_href} className="shrink-0">
                      <Button
                        variant="outline"
                        size="sm"
                        rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                      >
                        {insight.metric_value}
                      </Button>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <CardTitle>Customer Insights ({analytics.total_customers})</CardTitle>
              <Link
                href="/vendor/customers"
                className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"
              >
                Open Subscriber Directory
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
            <CardDescription>
              Vendor-scoped subscribers, active plans, and upcoming expiries
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CUSTOMER_SEGMENTS.map((seg) => (
              <button
                key={seg.value}
                type="button"
                onClick={() => {
                  setLoading(true);
                  setCustomerPage(0);
                  setCustomerSegment(seg.value);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  customerSegment === seg.value
                    ? "bg-brand text-white"
                    : "border border-border bg-surface text-stone-600 hover:bg-surface-muted"
                }`}
              >
                {seg.label}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {analytics.customers.length === 0 ? (
            <EmptyState
              title="No matching customers"
              description="No subscribers match the selected customer segment."
              icon={<Users className="h-6 w-6" />}
            />
          ) : (
            <ul className="divide-y divide-border">
              {analytics.customers.map((cust) => (
                <li
                  key={cust.student_id}
                  className="py-3 first:pt-0 last:pb-0 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">
                        {cust.student_name}
                      </span>
                      <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-mono text-stone-700">
                        {cust.registration_number}
                      </span>
                      <StatusBadge status={cust.subscription_status} />
                    </div>
                    <p className="text-xs text-stone-500">
                      {cust.current_plan_name} &middot; {cust.start_date} to{" "}
                      {cust.end_date}
                      {cust.days_until_expiry !== null &&
                        ` (${cust.days_until_expiry}d remaining)`}
                    </p>
                  </div>
                  <div className="text-xs text-stone-600 flex items-center gap-3">
                    <span>Active subs: {cust.active_subscriptions_count}</span>
                    <span>
                      Collected meals (all-time): {cust.collected_count}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {analytics.total_customers > CUSTOMER_PAGE_SIZE && (
            <div className="flex items-center justify-between pt-2 border-t border-border">
              <span className="text-xs text-stone-500">
                Page {customerPage + 1}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={customerPage === 0}
                  onClick={() => {
                    setLoading(true);
                    setCustomerPage((p) => Math.max(0, p - 1));
                  }}
                  leftIcon={<ChevronLeft className="h-4 w-4" />}
                >
                  Prev
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={
                    (customerPage + 1) * CUSTOMER_PAGE_SIZE >=
                    analytics.total_customers
                  }
                  onClick={() => {
                    setLoading(true);
                    setCustomerPage((p) => p + 1);
                  }}
                  rightIcon={<ChevronRight className="h-4 w-4" />}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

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
