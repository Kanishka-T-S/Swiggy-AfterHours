"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  FilterX,
  History,
  Store,
} from "lucide-react";

import { AppShell } from "@/components/layout";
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
import { ProtectedRoute } from "@/features/auth/protected-route";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api-client";
import { collectionService } from "@/services/collection-service";
import { mealService } from "@/services/meal-service";
import type {
  Meal,
  MealAbsence,
  MealSchedule,
  MealScheduleStatus,
  MealType,
  Vendor,
} from "@/types/api";

const PAGE_SIZE = 15;

function MealHistoryContent() {
  const { accessToken } = useAuth();

  const [schedules, setSchedules] = useState<MealSchedule[]>([]);
  const [absences, setAbsences] = useState<MealAbsence[]>([]);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [mealTypeFilter, setMealTypeFilter] = useState<"all" | MealType>("all");
  const [vendorFilter, setVendorFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | MealScheduleStatus>(
    "all"
  );
  const [absenceFilter, setAbsenceFilter] = useState<
    "all" | "with_absence" | "without_absence"
  >("all");
  const [page, setPage] = useState(0);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    async function loadHistory() {
      try {
        const [tracker, mealsData, vendorsData] = await Promise.all([
          collectionService.getMyTracker(accessToken ?? undefined),
          mealService.listMeals({ limit: 100 }),
          mealService.listVendors({ limit: 100 }),
        ]);
        if (!active) return;

        // Deduplicate by schedule.id across tracker buckets
        const byId = new Map<number, MealSchedule>();
        for (const s of [
          ...tracker.upcoming_meals,
          ...tracker.collected_meals,
          ...tracker.missed_meals,
          ...tracker.cancelled_meals,
        ]) {
          byId.set(s.id, s);
        }
        const combined = Array.from(byId.values()).sort((a, b) =>
          b.scheduled_datetime.localeCompare(a.scheduled_datetime)
        );
        setSchedules(combined);
        setAbsences(tracker.absence_history);
        setMeals(mealsData);
        setVendors(vendorsData);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load your meal history."
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadHistory();
    return () => {
      active = false;
    };
  }, [accessToken, reloadTick]);

  const mealById = useMemo(
    () => new Map(meals.map((m) => [m.id, m])),
    [meals]
  );
  const vendorById = useMemo(
    () => new Map(vendors.map((v) => [v.id, v])),
    [vendors]
  );
  const absenceByScheduleId = useMemo(
    () => new Map(absences.map((a) => [a.meal_schedule_id, a])),
    [absences]
  );

  const filtered = useMemo(() => {
    return schedules.filter((s) => {
      if (fromDate && s.scheduled_date < fromDate) return false;
      if (toDate && s.scheduled_date > toDate) return false;
      if (mealTypeFilter !== "all" && s.meal_type !== mealTypeFilter) {
        return false;
      }
      if (vendorFilter !== "all" && String(s.vendor_id) !== vendorFilter) {
        return false;
      }
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      const hasAbsence = absenceByScheduleId.has(s.id);
      if (absenceFilter === "with_absence" && !hasAbsence) return false;
      if (absenceFilter === "without_absence" && hasAbsence) return false;
      return true;
    });
  }, [
    schedules,
    fromDate,
    toDate,
    mealTypeFilter,
    vendorFilter,
    statusFilter,
    absenceFilter,
    absenceByScheduleId,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pagedItems = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  function clearFilters() {
    setFromDate("");
    setToDate("");
    setMealTypeFilter("all");
    setVendorFilter("all");
    setStatusFilter("all");
    setAbsenceFilter("all");
    setPage(0);
  }

  if (loading) {
    return <LoadingState message="Loading meal history..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Could not load meal history"
        message={error}
        onRetry={retryLoad}
      />
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Filter Meal History</CardTitle>
          <CardDescription>
            Filter your scheduled, collected, missed, and absence-cancelled
            meals
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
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
                htmlFor="history_meal_type"
                className="text-sm font-medium text-stone-800"
              >
                Meal Type
              </label>
              <select
                id="history_meal_type"
                value={mealTypeFilter}
                onChange={(e) => {
                  setMealTypeFilter(e.target.value as "all" | MealType);
                  setPage(0);
                }}
                className="h-10 rounded-xl border border-border bg-surface px-3 text-sm"
              >
                <option value="all">All</option>
                <option value="breakfast">Breakfast</option>
                <option value="lunch">Lunch</option>
                <option value="dinner">Dinner</option>
                <option value="snacks">Snacks</option>
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="history_vendor"
                className="text-sm font-medium text-stone-800"
              >
                Vendor
              </label>
              <select
                id="history_vendor"
                value={vendorFilter}
                onChange={(e) => {
                  setVendorFilter(e.target.value);
                  setPage(0);
                }}
                className="h-10 rounded-xl border border-border bg-surface px-3 text-sm"
              >
                <option value="all">All Vendors</option>
                {vendors.map((v) => (
                  <option key={v.id} value={String(v.id)}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="history_status"
                className="text-sm font-medium text-stone-800"
              >
                Status
              </label>
              <select
                id="history_status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(
                    e.target.value as "all" | MealScheduleStatus
                  );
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
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="history_absence"
                className="text-sm font-medium text-stone-800"
              >
                Absence
              </label>
              <select
                id="history_absence"
                value={absenceFilter}
                onChange={(e) => {
                  setAbsenceFilter(
                    e.target.value as
                      | "all"
                      | "with_absence"
                      | "without_absence"
                  );
                  setPage(0);
                }}
                className="h-10 rounded-xl border border-border bg-surface px-3 text-sm"
              >
                <option value="all">All</option>
                <option value="with_absence">Cancelled via Absence</option>
                <option value="without_absence">No Absence Declared</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-stone-500">
            <span>{filtered.length} matching records</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={clearFilters}
              leftIcon={<FilterX className="h-3.5 w-3.5" />}
            >
              Clear Filters
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle>Activity Timeline</CardTitle>
            <CardDescription>
              Page {page + 1} of {totalPages}
            </CardDescription>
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
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              rightIcon={<ChevronRight className="h-4 w-4" />}
            >
              Next
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {pagedItems.length === 0 ? (
            <EmptyState
              title="No meal history found"
              description="No meal records match your current filters."
              icon={<History className="h-6 w-6" />}
            />
          ) : (
            <ul className="divide-y divide-border">
              {pagedItems.map((sched) => {
                const meal = mealById.get(sched.meal_id);
                const vendor = vendorById.get(sched.vendor_id);
                const absence = absenceByScheduleId.get(sched.id);

                return (
                  <li
                    key={sched.id}
                    className="py-3.5 first:pt-0 last:pb-0 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          {meal?.name ?? `Meal #${sched.meal_id}`}
                        </span>
                        <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-medium capitalize text-stone-700">
                          {sched.meal_type}
                        </span>
                        <StatusBadge
                          status={sched.status}
                          label={
                            absence
                              ? "Cancelled (Absence)"
                              : sched.status
                          }
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500">
                        <span>{sched.scheduled_date}</span>
                        <span className="inline-flex items-center gap-1">
                          <Store className="h-3.5 w-3.5" />
                          {vendor?.name ?? `Vendor #${sched.vendor_id}`}
                        </span>
                        <span>Sub #{sched.subscription_id}</span>
                      </div>
                    </div>

                    <div className="text-left sm:text-right text-xs">
                      <p className="font-semibold text-foreground">
                        Meal Value: ₹{Number(sched.unit_price).toFixed(2)}
                      </p>
                      {absence && (
                        <p className="font-semibold text-emerald-700">
                          Credit Earned: +₹
                          {Number(absence.credit_amount).toFixed(2)} (
                          {Number(absence.credit_percentage)}%)
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function MealHistoryPage() {
  return (
    <AppShell pageTitle="Meal History">
      <ProtectedRoute>
        <MealHistoryContent />
      </ProtectedRoute>
    </AppShell>
  );
}
