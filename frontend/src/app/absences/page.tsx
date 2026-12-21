"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BadgeCheck,
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  Clock,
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
  LoadingState,
  Modal,
  StatusBadge,
} from "@/components/ui";
import { ProtectedRoute } from "@/features/auth/protected-route";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api-client";
import { absenceService } from "@/services/absence-service";
import { mealService } from "@/services/meal-service";
import { subscriptionService } from "@/services/subscription-service";
import type { Meal, MealAbsence, MealSchedule, Vendor } from "@/types/api";

const ABSENCE_PAGE_SIZE = 15;

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function AbsencesContent() {
  const { accessToken } = useAuth();

  const [schedules, setSchedules] = useState<MealSchedule[]>([]);
  const [absences, setAbsences] = useState<MealAbsence[]>([]);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [page, setPage] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [nowMs, setNowMs] = useState<number>(0);

  const [selectedSchedule, setSelectedSchedule] = useState<MealSchedule | null>(
    null
  );
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;

    async function loadAbsenceData() {
      try {
        const [schedulesData, absencesData, mealsData, vendorsData] =
          await Promise.all([
            subscriptionService.listMySchedules(
              { limit: 150 },
              accessToken ?? undefined
            ),
            absenceService.listMyAbsences(
              { skip: page * ABSENCE_PAGE_SIZE, limit: ABSENCE_PAGE_SIZE },
              accessToken ?? undefined
            ),
            mealService.listMeals({ limit: 100 }),
            mealService.listVendors({ limit: 100 }),
          ]);
        if (!active) return;
        setSchedules(schedulesData);
        setAbsences(absencesData);
        setMeals(mealsData);
        setVendors(vendorsData);
        setNowMs(Date.now());
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load schedules and absence records."
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadAbsenceData();
    return () => {
      active = false;
    };
  }, [accessToken, page, reloadTick]);

  const mealById = useMemo(
    () => new Map(meals.map((m) => [m.id, m])),
    [meals]
  );
  const vendorById = useMemo(
    () => new Map(vendors.map((v) => [v.id, v])),
    [vendors]
  );
  const scheduleById = useMemo(
    () => new Map(schedules.map((s) => [s.id, s])),
    [schedules]
  );

  const upcomingScheduled = useMemo(
    () => schedules.filter((s) => s.status === "scheduled"),
    [schedules]
  );

  function openDeclareModal(sched: MealSchedule) {
    setSelectedSchedule(sched);
    setReason("");
    setSubmitError(null);
  }

  function closeDeclareModal() {
    if (submitting) return;
    setSelectedSchedule(null);
    setSubmitError(null);
  }

  async function confirmDeclareAbsence() {
    if (!accessToken || !selectedSchedule || submitting) return;
    if (reason.length > 300) {
      setSubmitError("Reason cannot exceed 300 characters.");
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    setSuccessNotice(null);

    try {
      const created = await absenceService.declareAbsence(
        {
          meal_schedule_id: selectedSchedule.id,
          reason: reason.trim() || undefined,
        },
        accessToken
      );
      setSuccessNotice(
        `Absence recorded! Wallet credited ₹${Number(created.credit_amount).toFixed(2)} (${Number(created.credit_percentage)}% of meal value).`
      );
      setSelectedSchedule(null);
      setPage(0);
      setReloadTick((prev) => prev + 1);
    } catch (err) {
      setSubmitError(
        err instanceof ApiError
          ? err.detail
          : "Unable to declare absence for this meal."
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <LoadingState message="Loading schedules and absence history..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Could not load absences"
        message={error}
        onRetry={retryLoad}
      />
    );
  }

  return (
    <div className="space-y-6">
      {successNotice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <BadgeCheck className="h-5 w-5 text-emerald-600 shrink-0" />
          <span>{successNotice}</span>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Upcoming Scheduled Meals</CardTitle>
          <CardDescription>
            Declare absence before the cutoff time to receive eligible wallet
            credits.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {upcomingScheduled.length === 0 ? (
            <EmptyState
              title="No upcoming scheduled meals"
              description="Only meals with 'scheduled' status are eligible for absence declaration."
              icon={<CalendarOff className="h-6 w-6" />}
            />
          ) : (
            <ul className="divide-y divide-border">
              {upcomingScheduled.map((sched) => {
                const meal = mealById.get(sched.meal_id);
                const vendor = vendorById.get(sched.vendor_id);
                const cutoffMs = new Date(sched.cutoff_datetime).getTime();
                const isBeforeCutoff =
                  Number.isFinite(cutoffMs) && nowMs > 0 && nowMs <= cutoffMs;

                return (
                  <li
                    key={sched.id}
                    className="py-4 first:pt-0 last:pb-0 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          {meal?.name ?? `Meal #${sched.meal_id}`}
                        </span>
                        <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-medium capitalize text-stone-700">
                          {sched.meal_type}
                        </span>
                        <StatusBadge status={sched.status} />
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500">
                        <span>
                          {sched.scheduled_date} at{" "}
                          {formatTime(sched.scheduled_datetime)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Store className="h-3.5 w-3.5" />
                          {vendor?.name ?? `Vendor #${sched.vendor_id}`}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" />
                          Cutoff: {formatDateTime(sched.cutoff_datetime)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <StatusBadge
                        status={isBeforeCutoff ? "active" : "expired"}
                        label={isBeforeCutoff ? "Eligible" : "Past Cutoff"}
                        tone={isBeforeCutoff ? "success" : "danger"}
                      />
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!isBeforeCutoff}
                        onClick={() => openDeclareModal(sched)}
                      >
                        Declare Absence
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle>Absence History</CardTitle>
            <CardDescription>
              Recorded absences and wallet credits issued
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page === 0}
              onClick={() => {
                setLoading(true);
                setPage((p) => Math.max(0, p - 1));
              }}
              leftIcon={<ChevronLeft className="h-4 w-4" />}
            >
              Prev
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={absences.length < ABSENCE_PAGE_SIZE}
              onClick={() => {
                setLoading(true);
                setPage((p) => p + 1);
              }}
              rightIcon={<ChevronRight className="h-4 w-4" />}
            >
              Next
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {absences.length === 0 ? (
            <EmptyState
              title="No absences declared yet"
              description="Your declared meal absences and earned credits will appear here."
              icon={<CalendarOff className="h-6 w-6" />}
            />
          ) : (
            <ul className="divide-y divide-border">
              {absences.map((abs) => {
                const sched = scheduleById.get(abs.meal_schedule_id);
                const meal = sched ? mealById.get(sched.meal_id) : undefined;
                return (
                  <li
                    key={abs.id}
                    className="py-3.5 first:pt-0 last:pb-0 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          {meal?.name ?? `Schedule #${abs.meal_schedule_id}`}
                        </span>
                        {sched && (
                          <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-medium capitalize text-stone-700">
                            {sched.meal_type} &middot; {sched.scheduled_date}
                          </span>
                        )}
                        <StatusBadge status={abs.status} />
                      </div>
                      {abs.reason && (
                        <p className="text-xs text-stone-600">
                          Reason: {abs.reason}
                        </p>
                      )}
                      <p className="text-[11px] text-stone-400">
                        Declared: {formatDateTime(abs.declared_at)}
                      </p>
                    </div>
                    <div className="text-left sm:text-right">
                      <p className="text-sm font-bold text-emerald-700">
                        +₹{Number(abs.credit_amount).toFixed(2)}
                      </p>
                      <p className="text-xs text-stone-500">
                        {Number(abs.credit_percentage)}% credit rate
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Modal
        isOpen={selectedSchedule !== null}
        onClose={closeDeclareModal}
        title="Declare Meal Absence"
        description="Cancels this meal allocation and credits your wallet if before cutoff."
      >
        {selectedSchedule && (
          <div className="space-y-4">
            {submitError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                {submitError}
              </div>
            )}

            <div className="rounded-xl bg-surface-muted p-4 space-y-1 text-xs text-stone-600">
              <p className="text-sm font-semibold text-foreground">
                {mealById.get(selectedSchedule.meal_id)?.name ??
                  `Meal #${selectedSchedule.meal_id}`}
              </p>
              <p className="capitalize">
                {selectedSchedule.meal_type} &middot;{" "}
                {selectedSchedule.scheduled_date}
              </p>
              <p>Cutoff: {formatDateTime(selectedSchedule.cutoff_datetime)}</p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="absence_reason"
                className="text-sm font-medium text-stone-800"
              >
                Reason (optional)
              </label>
              <textarea
                id="absence_reason"
                rows={3}
                maxLength={300}
                placeholder="e.g., Hackathon, evening lab, travel..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface p-3 text-sm text-foreground placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand"
              />
              <p className="text-[11px] text-stone-400 text-right">
                {reason.length}/300
              </p>
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button
                variant="outline"
                onClick={closeDeclareModal}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                isLoading={submitting}
                onClick={() => void confirmDeclareAbsence()}
              >
                Confirm Absence
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function AbsencesPage() {
  return (
    <AppShell pageTitle="Absence Management">
      <ProtectedRoute>
        <AbsencesContent />
      </ProtectedRoute>
    </AppShell>
  );
}
