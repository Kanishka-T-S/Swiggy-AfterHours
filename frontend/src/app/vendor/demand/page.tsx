"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  MapPin,
  Search,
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
  MealScheduleStatus,
  MealType,
  VendorMealDemandItem,
} from "@/types/api";

const PAGE_SIZE = 15;

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function VendorDemandContent() {
  const { accessToken } = useVendorAuth();

  const [items, setItems] = useState<VendorMealDemandItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [mealType, setMealType] = useState<"all" | MealType>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | MealScheduleStatus>(
    "all"
  );
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);

  const todayIst = useMemo(() => getTodayIstIso(), []);
  const tomorrowIst = useMemo(() => addDaysIso(todayIst, 1), [todayIst]);
  const sevenDaysEndIst = useMemo(() => addDaysIso(todayIst, 6), [todayIst]);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    async function loadDemand() {
      try {
        const data = await vendorService.getDemand(accessToken ?? "", {
          from_date: fromDate || undefined,
          to_date: toDate || undefined,
          meal_type: mealType === "all" ? undefined : mealType,
          status: statusFilter === "all" ? undefined : statusFilter,
          search: search.trim() || undefined,
          skip: page * PAGE_SIZE,
          limit: PAGE_SIZE,
        });
        if (!active) return;
        setItems(data);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load upcoming meal demand."
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadDemand();
    return () => {
      active = false;
    };
  }, [
    accessToken,
    fromDate,
    toDate,
    mealType,
    statusFilter,
    search,
    page,
    reloadTick,
  ]);

  const summaryTotals = useMemo(() => {
    let pendingPrep = 0;
    let collected = 0;
    let readyToEatPrep = 0;
    let readyToCookPrep = 0;
    for (const item of items) {
      pendingPrep += item.pending_preparation_count;
      collected += item.collected_count;
      if (item.food_format === "ready_to_eat") {
        readyToEatPrep += item.pending_preparation_count;
      } else if (item.food_format === "ready_to_cook") {
        readyToCookPrep += item.pending_preparation_count;
      }
    }
    return { pendingPrep, collected, readyToEatPrep, readyToCookPrep };
  }, [items]);

  function applyPreset(preset: "today" | "tomorrow" | "next7" | "clear") {
    setPage(0);
    if (preset === "today") {
      setFromDate(todayIst);
      setToDate(todayIst);
    } else if (preset === "tomorrow") {
      setFromDate(tomorrowIst);
      setToDate(tomorrowIst);
    } else if (preset === "next7") {
      setFromDate(todayIst);
      setToDate(sevenDaysEndIst);
    } else {
      setFromDate("");
      setToDate("");
      setMealType("all");
      setStatusFilter("all");
      setSearch("");
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Filter Meal Demand</CardTitle>
            <CardDescription>
              Aggregated preparation demand from active student subscriptions
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={
                fromDate === todayIst && toDate === todayIst
                  ? "primary"
                  : "outline"
              }
              size="sm"
              onClick={() => applyPreset("today")}
            >
              Today
            </Button>
            <Button
              type="button"
              variant={
                fromDate === tomorrowIst && toDate === tomorrowIst
                  ? "primary"
                  : "outline"
              }
              size="sm"
              onClick={() => applyPreset("tomorrow")}
            >
              Tomorrow
            </Button>
            <Button
              type="button"
              variant={
                fromDate === todayIst && toDate === sevenDaysEndIst
                  ? "primary"
                  : "outline"
              }
              size="sm"
              onClick={() => applyPreset("next7")}
            >
              Next 7 Days
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => applyPreset("clear")}
            >
              Clear
            </Button>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Input
            label="Search Meal"
            placeholder="Meal name..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
            leftIcon={<Search className="h-4 w-4" />}
          />
          <Input
            label="From Date"
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(0);
            }}
          />
          <Input
            label="To Date"
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(0);
            }}
          />
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="demand_meal_type"
              className="text-sm font-medium text-stone-800"
            >
              Meal Type
            </label>
            <select
              id="demand_meal_type"
              value={mealType}
              onChange={(e) => {
                setMealType(e.target.value as "all" | MealType);
                setPage(0);
              }}
              className="h-10 rounded-xl border border-border bg-surface px-3 text-sm"
            >
              <option value="all">All Types</option>
              <option value="breakfast">Breakfast</option>
              <option value="lunch">Lunch</option>
              <option value="dinner">Dinner</option>
              <option value="snacks">Snacks</option>
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="demand_status"
              className="text-sm font-medium text-stone-800"
            >
              Status
            </label>
            <select
              id="demand_status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as "all" | MealScheduleStatus);
                setPage(0);
              }}
              className="h-10 rounded-xl border border-border bg-surface px-3 text-sm"
            >
              <option value="all">All Statuses</option>
              <option value="scheduled">Scheduled</option>
              <option value="collected">Collected</option>
              <option value="cancelled">Cancelled</option>
              <option value="missed">Missed</option>
            </select>
          </div>
        </CardContent>
      </Card>

      {!loading && !error && items.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-border bg-surface p-4">
            <p className="text-xs text-stone-500">Pending Preparation</p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {summaryTotals.pendingPrep}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-4">
            <p className="text-xs text-stone-500">Already Collected</p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">
              {summaryTotals.collected}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-4">
            <p className="text-xs text-stone-500">Ready-to-Eat Prep</p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {summaryTotals.readyToEatPrep}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-4">
            <p className="text-xs text-stone-500">Ready-to-Cook Prep</p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {summaryTotals.readyToCookPrep}
            </p>
          </div>
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle>Kitchen Demand Schedule</CardTitle>
            <CardDescription>Page {page + 1}</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              leftIcon={<ChevronLeft className="h-4 w-4" />}
            >
              Prev
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={items.length < PAGE_SIZE}
              onClick={() => setPage((p) => p + 1)}
              rightIcon={<ChevronRight className="h-4 w-4" />}
            >
              Next
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <LoadingState message="Loading kitchen demand..." />
          ) : error ? (
            <ErrorState
              title="Could not load demand"
              message={error}
              onRetry={retryLoad}
            />
          ) : items.length === 0 ? (
            <EmptyState
              title="No meal demand found"
              description="No scheduled demand records match your current filters."
              icon={<ClipboardList className="h-6 w-6" />}
            />
          ) : (
            <ul className="divide-y divide-border">
              {items.map((item) => (
                <li
                  key={`${item.scheduled_date}-${item.meal_type}-${item.meal_id}-${item.food_format}`}
                  className="py-4 first:pt-0 last:pb-0 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">
                        {item.meal_name}
                      </span>
                      <span className="rounded-md bg-brand-soft px-2 py-0.5 text-[11px] font-medium capitalize text-orange-800">
                        {item.meal_type}
                      </span>
                      <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-medium capitalize text-stone-700">
                        {item.food_format.replace(/_/g, " ")}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500">
                      <span>{item.scheduled_date}</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        {formatTime(item.scheduled_datetime)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" />
                        {item.pickup_point_name ?? "Unassigned pickup batch"}
                      </span>
                      {item.daily_capacity !== null &&
                        item.capacity_utilization_pct !== null && (
                          <span className="font-medium text-stone-700">
                            Capacity: {item.pending_preparation_count}/
                            {item.daily_capacity} (
                            {item.capacity_utilization_pct}%)
                          </span>
                        )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      status="scheduled"
                      label={`${item.pending_preparation_count} Prep Needed`}
                    />
                    <StatusBadge
                      status="collected"
                      label={`${item.collected_count} Collected`}
                    />
                    {item.cancelled_count > 0 && (
                      <StatusBadge
                        status="cancelled"
                        label={`${item.cancelled_count} Cancelled`}
                      />
                    )}
                    {item.missed_count > 0 && (
                      <StatusBadge
                        status="missed"
                        label={`${item.missed_count} Missed`}
                      />
                    )}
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

export default function VendorDemandPage() {
  return (
    <VendorProtectedRoute>
      <VendorShell pageTitle="Upcoming Demand">
        <VendorDemandContent />
      </VendorShell>
    </VendorProtectedRoute>
  );
}
