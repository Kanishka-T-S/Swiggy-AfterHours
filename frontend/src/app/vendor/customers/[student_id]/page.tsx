"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  GitBranch,
  History,
  Info,
  MapPin,
  MessageSquarePlus,
  RotateCcw,
  StickyNote,
  User,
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
  LoadingState,
  StatusBadge,
} from "@/components/ui";
import { VendorShell } from "@/components/vendor/vendor-shell";
import { VendorProtectedRoute } from "@/features/vendor-auth/vendor-protected-route";
import { useVendorAuth } from "@/hooks/use-vendor-auth";
import { ApiError } from "@/lib/api-client";
import { getTodayIstIso } from "@/lib/dates";
import { formatWeekdaysSummary } from "@/lib/weekdays";
import { vendorService } from "@/services/vendor-service";
import type {
  MealScheduleStatus,
  VendorCrmFollowUpStatus,
  VendorCrmNoteType,
  VendorCustomerDetailResponse,
  VendorCustomerNote,
  VendorCustomerSubscriptionItem,
} from "@/types/api";

const SCHEDULE_PAGE_SIZE = 20;
const MAX_NOTE_LENGTH = 1000;

const NOTE_TYPE_OPTIONS: { value: VendorCrmNoteType; label: string }[] = [
  { value: "general", label: "General" },
  { value: "renewal_followup", label: "Renewal Follow-up" },
  { value: "issue", label: "Issue" },
];

const FOLLOW_UP_STATUS_OPTIONS: {
  value: VendorCrmFollowUpStatus;
  label: string;
}[] = [
  { value: "none", label: "No Follow-up" },
  { value: "open", label: "Open Follow-up" },
  { value: "resolved", label: "Resolved" },
];

const NOTE_FILTER_TABS: {
  value: "all" | VendorCrmFollowUpStatus;
  label: string;
}[] = [
  { value: "all", label: "All" },
  { value: "open", label: "Open follow-ups" },
  { value: "resolved", label: "Resolved follow-ups" },
  { value: "none", label: "No follow-up" },
];

function renderNoteTypeBadge(noteType: VendorCrmNoteType) {
  if (noteType === "renewal_followup") {
    return (
      <span className="inline-flex items-center rounded-full border border-orange-200 bg-brand-soft px-2.5 py-0.5 text-xs font-medium text-orange-800">
        Renewal Follow-up
      </span>
    );
  }
  if (noteType === "issue") {
    return (
      <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
        Issue
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-stone-200 bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-700">
      General
    </span>
  );
}

function renderFollowUpBadge(followUpStatus: VendorCrmFollowUpStatus) {
  if (followUpStatus === "open") {
    return (
      <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
        Open Follow-up
      </span>
    );
  }
  if (followUpStatus === "resolved") {
    return (
      <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
        Resolved
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-stone-200 bg-surface-muted px-2.5 py-0.5 text-xs font-medium text-stone-600">
      No Follow-up
    </span>
  );
}

const SCHEDULE_FILTER_TABS: {
  value: "all" | MealScheduleStatus;
  label: string;
}[] = [
  { value: "all", label: "All" },
  { value: "scheduled", label: "Scheduled" },
  { value: "collected", label: "Collected" },
  { value: "missed", label: "Missed" },
  { value: "cancelled", label: "Cancelled" },
];

const CURRENT_SUB_STATUSES = new Set(["active", "paused", "pending_payment"]);

function parsePositiveIntId(raw: string | string[] | undefined): number | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

function formatDateTime(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  });
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

function formatFoodFormat(format: string): string {
  return format.replace(/_/g, " ");
}

function SubscriptionCard({
  sub,
  subscriptionById,
}: {
  sub: VendorCustomerSubscriptionItem;
  subscriptionById: Map<number, VendorCustomerSubscriptionItem>;
}) {
  const parent =
    sub.renewed_from_subscription_id !== null
      ? subscriptionById.get(sub.renewed_from_subscription_id)
      : undefined;

  return (
    <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-semibold text-foreground">
              {sub.meal_plan_name}
            </h4>
            <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-medium capitalize text-stone-700">
              {sub.duration_type}
            </span>
          </div>
          <p className="text-xs text-stone-500 mt-0.5">
            Subscription #{sub.id} • {sub.start_date} → {sub.end_date} • ₹
            {sub.total_price}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge status={sub.status} />
          <span className="rounded-full border border-border bg-surface-muted px-2 py-0.5 text-[11px] font-medium capitalize text-stone-600">
            Payment: {sub.payment_status.replace(/_/g, " ")}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 text-xs text-stone-600 sm:grid-cols-3">
        <div>
          <span className="font-medium text-stone-800">Meal types:</span>{" "}
          <span className="capitalize">
            {sub.selected_meal_types.join(", ")}
          </span>
        </div>
        <div>
          <span className="font-medium text-stone-800">Weekdays:</span>{" "}
          {formatWeekdaysSummary(sub.selected_weekdays)}
        </div>
        <div>
          <span className="font-medium text-stone-800">Food format:</span>{" "}
          <span className="capitalize">
            {formatFoodFormat(sub.preferred_food_format)}
          </span>
        </div>
      </div>

      {sub.renewed_from_subscription_id !== null && (
        <div className="flex items-center gap-1.5 rounded-lg bg-brand-soft/60 px-2.5 py-1.5 text-xs text-orange-900">
          <GitBranch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {parent
              ? `Renewed from Subscription #${parent.id} (${parent.meal_plan_name}, ${parent.start_date} → ${parent.end_date})`
              : `Renewed from Subscription #${sub.renewed_from_subscription_id}`}
          </span>
        </div>
      )}

      {(sub.paused_at || sub.cancelled_at || sub.expired_at) && (
        <div className="flex flex-wrap gap-3 text-[11px] text-stone-500">
          {sub.paused_at && (
            <span>Paused: {formatDateTime(sub.paused_at)}</span>
          )}
          {sub.cancelled_at && (
            <span>Cancelled: {formatDateTime(sub.cancelled_at)}</span>
          )}
          {sub.expired_at && (
            <span>Expired: {formatDateTime(sub.expired_at)}</span>
          )}
        </div>
      )}

      <div className="border-t border-border pt-2.5 flex flex-col gap-1 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium text-stone-700">
            Structural eligibility estimate:
          </span>
          {sub.is_renew_eligible ? (
            <span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
              Structurally eligible for renewal
            </span>
          ) : (
            <span className="inline-flex items-center rounded-md bg-stone-100 px-2 py-0.5 font-medium text-stone-700">
              Not eligible
              {sub.renewal_ineligible_reason
                ? ` — ${sub.renewal_ineligible_reason}`
                : ""}
            </span>
          )}
        </div>
        <p className="text-[11px] text-stone-500 flex items-center gap-1">
          <Info className="h-3 w-3 shrink-0" aria-hidden="true" />
          Final eligibility (subscriber caps and overlapping active dates) is
          checked when the customer submits a renewal.
        </p>
      </div>
    </div>
  );
}

export function VendorCustomerDetailContent({
  studentIdParam,
}: {
  studentIdParam?: string;
}) {
  const params = useParams<{ student_id?: string }>();
  const rawStudentId = studentIdParam ?? params?.student_id;
  const studentId = parsePositiveIntId(rawStudentId);

  const { accessToken } = useVendorAuth();

  const [data, setData] = useState<VendorCustomerDetailResponse | null>(null);
  const [loading, setLoading] = useState(() => studentId !== null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [scheduleStatus, setScheduleStatus] = useState<
    "all" | MealScheduleStatus
  >("all");
  const [schedulePage, setSchedulePage] = useState(0);

  // CRM Notes & Follow-ups state
  const [noteFilter, setNoteFilter] = useState<
    "all" | VendorCrmFollowUpStatus
  >("all");
  const [showAddNoteForm, setShowAddNoteForm] = useState(false);
  const [newNoteType, setNewNoteType] = useState<VendorCrmNoteType>("general");
  const [newFollowUpStatus, setNewFollowUpStatus] =
    useState<VendorCrmFollowUpStatus>("none");
  const [newSubscriptionId, setNewSubscriptionId] = useState("");
  const [newNoteText, setNewNoteText] = useState("");
  const [createNoteError, setCreateNoteError] = useState<string | null>(null);
  const [submittingNote, setSubmittingNote] = useState(false);

  const [editingNoteId, setEditingNoteId] = useState<number | null>(null);
  const [editNoteType, setEditNoteType] =
    useState<VendorCrmNoteType>("general");
  const [editFollowUpStatus, setEditFollowUpStatus] =
    useState<VendorCrmFollowUpStatus>("none");
  const [editNoteText, setEditNoteText] = useState("");
  const [updateNoteError, setUpdateNoteError] = useState<string | null>(null);
  const [updatingNoteId, setUpdatingNoteId] = useState<number | null>(null);
  const [noteSuccessMessage, setNoteSuccessMessage] = useState<string | null>(
    null
  );

  useEffect(() => {
    if (studentId === null || !accessToken) return;
    let active = true;

    async function loadDetail() {
      setRefreshing(true);
      setError(null);
      setErrorStatus(null);
      try {
        const res = await vendorService.getCustomerDetail(
          accessToken ?? "",
          studentId as number,
          {
            schedule_status:
              scheduleStatus === "all" ? undefined : scheduleStatus,
            schedule_skip: schedulePage * SCHEDULE_PAGE_SIZE,
            schedule_limit: SCHEDULE_PAGE_SIZE,
          }
        );
        if (!active) return;
        setData(res);
      } catch (err) {
        if (!active) return;
        setData(null);
        if (err instanceof ApiError) {
          setError(err.detail);
          setErrorStatus(err.status);
        } else {
          setError("Unable to load customer profile.");
          setErrorStatus(null);
        }
      } finally {
        if (active) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    }

    void loadDetail();
    return () => {
      active = false;
    };
  }, [accessToken, studentId, scheduleStatus, schedulePage, reloadTick]);

  const retryLoad = useCallback(() => {
    setError(null);
    setErrorStatus(null);
    setLoading((prev) => prev || data === null);
    setReloadTick((prev) => prev + 1);
  }, [data]);

  const refreshDetailAfterNoteMutation = useCallback(async () => {
    if (studentId === null || !accessToken) return;
    const fresh = await vendorService.getCustomerDetail(
      accessToken,
      studentId,
      {
        schedule_status:
          scheduleStatus === "all" ? undefined : scheduleStatus,
        schedule_skip: schedulePage * SCHEDULE_PAGE_SIZE,
        schedule_limit: SCHEDULE_PAGE_SIZE,
      }
    );
    setData(fresh);
  }, [accessToken, studentId, scheduleStatus, schedulePage]);

  const handleCreateNote = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (studentId === null || !accessToken || submittingNote) return;

    const trimmed = newNoteText.trim();
    if (!trimmed) {
      setCreateNoteError("Note text cannot be empty.");
      return;
    }
    if (trimmed.length > MAX_NOTE_LENGTH) {
      setCreateNoteError(
        `Note text cannot exceed ${MAX_NOTE_LENGTH} characters.`
      );
      return;
    }

    setSubmittingNote(true);
    setCreateNoteError(null);
    setNoteSuccessMessage(null);
    try {
      await vendorService.createCustomerNote(accessToken, studentId, {
        subscription_id: newSubscriptionId ? Number(newSubscriptionId) : null,
        note_type: newNoteType,
        follow_up_status: newFollowUpStatus,
        note_text: trimmed,
      });
      await refreshDetailAfterNoteMutation();
      setNewNoteType("general");
      setNewFollowUpStatus("none");
      setNewSubscriptionId("");
      setNewNoteText("");
      setShowAddNoteForm(false);
      setNoteSuccessMessage("Customer note added.");
    } catch (err) {
      setCreateNoteError(
        err instanceof ApiError ? err.detail : "Unable to save customer note."
      );
    } finally {
      setSubmittingNote(false);
    }
  };

  const startEditingNote = (note: VendorCustomerNote) => {
    setEditingNoteId(note.id);
    setEditNoteType(note.note_type);
    setEditFollowUpStatus(note.follow_up_status);
    setEditNoteText(note.note_text);
    setUpdateNoteError(null);
    setNoteSuccessMessage(null);
  };

  const handleSaveEditedNote = async (
    e: FormEvent<HTMLFormElement>,
    noteId: number
  ) => {
    e.preventDefault();
    if (studentId === null || !accessToken || updatingNoteId !== null) return;

    const trimmed = editNoteText.trim();
    if (!trimmed) {
      setUpdateNoteError("Note text cannot be empty.");
      return;
    }
    if (trimmed.length > MAX_NOTE_LENGTH) {
      setUpdateNoteError(
        `Note text cannot exceed ${MAX_NOTE_LENGTH} characters.`
      );
      return;
    }

    setUpdatingNoteId(noteId);
    setUpdateNoteError(null);
    setNoteSuccessMessage(null);
    try {
      await vendorService.updateCustomerNote(accessToken, studentId, noteId, {
        note_type: editNoteType,
        follow_up_status: editFollowUpStatus,
        note_text: trimmed,
      });
      await refreshDetailAfterNoteMutation();
      setEditingNoteId(null);
      setNoteSuccessMessage("Customer note updated.");
    } catch (err) {
      setUpdateNoteError(
        err instanceof ApiError
          ? err.detail
          : "Unable to update customer note."
      );
    } finally {
      setUpdatingNoteId(null);
    }
  };

  const handleQuickFollowUpStatus = async (
    noteId: number,
    nextStatus: VendorCrmFollowUpStatus
  ) => {
    if (studentId === null || !accessToken || updatingNoteId !== null) return;
    setUpdatingNoteId(noteId);
    setUpdateNoteError(null);
    setNoteSuccessMessage(null);
    try {
      await vendorService.updateCustomerNote(accessToken, studentId, noteId, {
        follow_up_status: nextStatus,
      });
      await refreshDetailAfterNoteMutation();
      setNoteSuccessMessage(
        nextStatus === "resolved"
          ? "Follow-up marked as resolved."
          : "Follow-up reopened."
      );
    } catch (err) {
      setUpdateNoteError(
        err instanceof ApiError
          ? err.detail
          : "Unable to update follow-up status."
      );
    } finally {
      setUpdatingNoteId(null);
    }
  };

  const todayIst = useMemo(() => getTodayIstIso(), []);

  const subscriptionById = useMemo(() => {
    const map = new Map<number, VendorCustomerSubscriptionItem>();
    for (const sub of data?.subscriptions ?? []) {
      map.set(sub.id, sub);
    }
    return map;
  }, [data?.subscriptions]);

  const currentSubscriptions = useMemo(
    () =>
      (data?.subscriptions ?? []).filter((s) =>
        CURRENT_SUB_STATUSES.has(s.status)
      ),
    [data?.subscriptions]
  );

  const historicalSubscriptions = useMemo(
    () =>
      (data?.subscriptions ?? []).filter(
        (s) => !CURRENT_SUB_STATUSES.has(s.status)
      ),
    [data?.subscriptions]
  );

  const upcomingMeals = useMemo(
    () =>
      (data?.schedules ?? []).filter(
        (s) => s.status === "scheduled" && s.scheduled_date >= todayIst
      ),
    [data?.schedules, todayIst]
  );

  const sortedNotes = useMemo(() => {
    return [...(data?.notes ?? [])].sort((a, b) => {
      const timeDiff =
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      if (!Number.isNaN(timeDiff) && timeDiff !== 0) {
        return timeDiff;
      }
      return b.id - a.id;
    });
  }, [data?.notes]);

  const noteCounts = useMemo(() => {
    let open = 0;
    let resolved = 0;
    for (const note of sortedNotes) {
      if (note.follow_up_status === "open") open += 1;
      else if (note.follow_up_status === "resolved") resolved += 1;
    }
    return {
      total: sortedNotes.length,
      open,
      resolved,
    };
  }, [sortedNotes]);

  const filteredNotes = useMemo(() => {
    if (noteFilter === "all") return sortedNotes;
    return sortedNotes.filter((n) => n.follow_up_status === noteFilter);
  }, [sortedNotes, noteFilter]);

  if (studentId === null) {
    return (
      <div className="space-y-4">
        <Link
          href="/vendor/customers"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Subscribers
        </Link>
        <ErrorState
          title="Invalid customer ID"
          message="The requested customer identifier is not valid."
        />
      </div>
    );
  }

  if (loading && data === null) {
    return (
      <div className="space-y-4">
        <Link
          href="/vendor/customers"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Subscribers
        </Link>
        <LoadingState message="Loading customer 360° profile..." />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-4">
        <Link
          href="/vendor/customers"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Subscribers
        </Link>
        <ErrorState
          title={
            errorStatus === 404
              ? "Customer not found"
              : "Could not load customer profile"
          }
          message={error}
          onRetry={errorStatus === 404 ? undefined : retryLoad}
        />
      </div>
    );
  }

  if (!data) {
    return null;
  }

  const { student, subscriptions, schedules, total_schedules } = data;
  const totalSchedulePages = Math.max(
    1,
    Math.ceil(total_schedules / SCHEDULE_PAGE_SIZE)
  );
  const hasPrevPage = schedulePage > 0;
  const hasNextPage =
    (schedulePage + 1) * SCHEDULE_PAGE_SIZE < total_schedules;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/vendor/customers"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Subscribers
        </Link>
      </div>

      {/* A. Customer Overview */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <User className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle>{student.name}</CardTitle>
                  <StatusBadge
                    status={student.is_active ? "active" : "inactive"}
                    label={student.is_active ? "Account active" : "Account inactive"}
                  />
                </div>
                <CardDescription className="mt-1">
                  <span className="font-mono">{student.registration_number}</span>{" "}
                  • {student.department} • Year {student.year_of_study}
                </CardDescription>
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-surface-muted/40 p-3.5">
              <p className="text-xs font-medium text-stone-500">
                Current Subscriptions
              </p>
              <p className="mt-1 text-2xl font-bold text-foreground">
                {currentSubscriptions.length}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-surface-muted/40 p-3.5">
              <p className="text-xs font-medium text-stone-500">
                Total Subscriptions (Your Kitchen)
              </p>
              <p className="mt-1 text-2xl font-bold text-foreground">
                {subscriptions.length}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-surface-muted/40 p-3.5">
              <p className="text-xs font-medium text-stone-500">
                Matching Schedules ({scheduleStatus === "all" ? "All Statuses" : scheduleStatus})
              </p>
              <p className="mt-1 text-2xl font-bold text-foreground">
                {total_schedules}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* B. Subscription History */}
      <Card>
        <CardHeader>
          <CardTitle>Subscription History ({subscriptions.length})</CardTitle>
          <CardDescription>
            Vendor-scoped current and historical meal subscriptions for this
            customer.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500">
              Current Subscriptions ({currentSubscriptions.length})
            </h3>
            {currentSubscriptions.length === 0 ? (
              <p className="text-sm text-stone-500">
                No active, paused, or pending-payment subscriptions.
              </p>
            ) : (
              <div className="space-y-3">
                {currentSubscriptions.map((sub) => (
                  <SubscriptionCard
                    key={sub.id}
                    sub={sub}
                    subscriptionById={subscriptionById}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3 border-t border-border pt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500">
              Historical Subscriptions ({historicalSubscriptions.length})
            </h3>
            {historicalSubscriptions.length === 0 ? (
              <p className="text-sm text-stone-500">
                No cancelled or expired subscriptions.
              </p>
            ) : (
              <div className="space-y-3">
                {historicalSubscriptions.map((sub) => (
                  <SubscriptionCard
                    key={sub.id}
                    sub={sub}
                    subscriptionById={subscriptionById}
                  />
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* C. Upcoming Meals (from currently loaded schedules) */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <CalendarClock
              className="h-4 w-4 text-brand"
              aria-hidden="true"
            />
            <CardTitle>
              Upcoming Meals (From Loaded Schedule Results)
            </CardTitle>
          </div>
          <CardDescription>
            Scheduled meals on or after {todayIst} (IST) within the currently
            loaded schedule page.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {upcomingMeals.length === 0 ? (
            <EmptyState
              title="No upcoming meals in loaded results"
              description="No scheduled meals on or after today (IST) appear in the current schedule page."
              icon={<CalendarClock className="h-6 w-6" />}
            />
          ) : (
            <ul className="divide-y divide-border">
              {upcomingMeals.map((meal) => (
                <li
                  key={meal.schedule_id}
                  className="py-3 first:pt-0 last:pb-0 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">
                        {meal.meal_name}
                      </span>
                      <span className="rounded-md bg-brand-soft px-2 py-0.5 text-[11px] font-medium capitalize text-orange-800">
                        {meal.meal_type}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500">
                      <span>{meal.scheduled_date}</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        {formatTime(meal.scheduled_datetime)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                        {meal.pickup_point_name ?? "Not assigned"}
                      </span>
                      {meal.batch_code && (
                        <span className="font-mono text-[11px]">
                          {meal.batch_code}
                          {meal.batch_status ? ` (${meal.batch_status})` : ""}
                        </span>
                      )}
                    </div>
                  </div>
                  <StatusBadge status={meal.status} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* D. Meal and Collection History */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-brand" aria-hidden="true" />
              <CardTitle>
                Meal &amp; Collection History (Matching schedules:{" "}
                {total_schedules})
              </CardTitle>
            </div>
            <CardDescription>
              Page {schedulePage + 1} of {totalSchedulePages} (
              {SCHEDULE_PAGE_SIZE} per page)
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            {refreshing && (
              <span className="text-xs text-stone-500" aria-live="polite">
                Refreshing...
              </span>
            )}
            <Button
              variant="outline"
              size="sm"
              disabled={!hasPrevPage || refreshing}
              onClick={() => setSchedulePage((p) => Math.max(0, p - 1))}
              leftIcon={<ChevronLeft className="h-4 w-4" />}
            >
              Prev
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!hasNextPage || refreshing}
              onClick={() => setSchedulePage((p) => p + 1)}
              rightIcon={<ChevronRight className="h-4 w-4" />}
            >
              Next
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Filter schedules by status"
          >
            {SCHEDULE_FILTER_TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => {
                  setScheduleStatus(tab.value);
                  setSchedulePage(0);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  scheduleStatus === tab.value
                    ? "bg-brand text-white"
                    : "border border-border bg-surface text-stone-600 hover:bg-surface-muted"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {schedules.length === 0 && schedulePage > 0 && total_schedules > 0 ? (
            <EmptyState
              title="This schedule page is empty"
              description="Return to the first schedule page to view matching results."
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSchedulePage(0)}
                >
                  Go to First Page
                </Button>
              }
            />
          ) : schedules.length === 0 ? (
            scheduleStatus === "all" ? (
              <EmptyState
                title="No meal schedule history"
                description="This customer does not have any scheduled meals with your kitchen yet."
                icon={<History className="h-6 w-6" />}
              />
            ) : (
              <EmptyState
                title="No matching schedules"
                description={`No schedules found with status "${scheduleStatus}".`}
                action={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setScheduleStatus("all");
                      setSchedulePage(0);
                    }}
                  >
                    Show All Schedules
                  </Button>
                }
              />
            )
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                      <th className="py-2.5 pr-4">Date</th>
                      <th className="py-2.5 pr-4">Meal</th>
                      <th className="py-2.5 pr-4">Type</th>
                      <th className="py-2.5 pr-4">Status</th>
                      <th className="py-2.5 pr-4">Collected At</th>
                      <th className="py-2.5 pr-4">Pickup Point</th>
                      <th className="py-2.5">Batch</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-sm">
                    {schedules.map((sched) => {
                      const collectedAt =
                        sched.status === "collected"
                          ? formatDateTime(sched.collected_at)
                          : null;
                      return (
                        <tr
                          key={sched.schedule_id}
                          className="hover:bg-surface-muted/50 transition-colors"
                        >
                          <td className="py-3 pr-4 whitespace-nowrap text-xs text-stone-700">
                            <div>{sched.scheduled_date}</div>
                            <div className="text-stone-500">
                              {formatTime(sched.scheduled_datetime)}
                            </div>
                          </td>
                          <td className="py-3 pr-4 font-medium text-foreground">
                            {sched.meal_name}
                          </td>
                          <td className="py-3 pr-4 capitalize text-xs text-stone-700">
                            {sched.meal_type}
                          </td>
                          <td className="py-3 pr-4">
                            <StatusBadge status={sched.status} />
                          </td>
                          <td className="py-3 pr-4 text-xs text-stone-600">
                            {collectedAt ?? "—"}
                          </td>
                          <td className="py-3 pr-4 text-xs text-stone-600">
                            {sched.pickup_point_name ?? "Not assigned"}
                          </td>
                          <td className="py-3 text-xs text-stone-600 font-mono">
                            {sched.batch_code
                              ? `${sched.batch_code}${
                                  sched.batch_status
                                    ? ` (${sched.batch_status})`
                                    : ""
                                }`
                              : "Not assigned"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <ul className="md:hidden divide-y divide-border">
                {schedules.map((sched) => {
                  const collectedAt =
                    sched.status === "collected"
                      ? formatDateTime(sched.collected_at)
                      : null;
                  return (
                    <li
                      key={sched.schedule_id}
                      className="py-3.5 first:pt-0 last:pb-0 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-foreground">
                            {sched.meal_name}
                          </p>
                          <p className="text-xs text-stone-500 capitalize">
                            {sched.meal_type} • {sched.scheduled_date} •{" "}
                            {formatTime(sched.scheduled_datetime)}
                          </p>
                        </div>
                        <StatusBadge status={sched.status} />
                      </div>
                      <div className="flex flex-wrap gap-3 text-xs text-stone-600">
                        <span>
                          Pickup: {sched.pickup_point_name ?? "Not assigned"}
                        </span>
                        <span>
                          Batch:{" "}
                          {sched.batch_code
                            ? `${sched.batch_code}${
                                sched.batch_status
                                  ? ` (${sched.batch_status})`
                                  : ""
                              }`
                            : "Not assigned"}
                        </span>
                        {collectedAt && <span>Collected: {collectedAt}</span>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </CardContent>
      </Card>

      {/* E. Customer Notes & Follow-ups (Vendor-Private) */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <StickyNote
                className="h-4 w-4 text-brand"
                aria-hidden="true"
              />
              <CardTitle>Customer Notes &amp; Follow-ups</CardTitle>
            </div>
            <CardDescription>
              Vendor-private service notes and renewal follow-ups. Not visible
              to students or other vendors.
            </CardDescription>
          </div>
          <Button
            variant={showAddNoteForm ? "outline" : "primary"}
            size="sm"
            onClick={() => {
              setShowAddNoteForm((prev) => !prev);
              setCreateNoteError(null);
              setNoteSuccessMessage(null);
            }}
            leftIcon={<MessageSquarePlus className="h-4 w-4" />}
          >
            {showAddNoteForm ? "Cancel" : "Add Note"}
          </Button>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-surface-muted/40 p-3">
              <p className="text-xs font-medium text-stone-500">Total Notes</p>
              <p className="mt-1 text-xl font-bold text-foreground">
                {noteCounts.total}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-surface-muted/40 p-3">
              <p className="text-xs font-medium text-stone-500">
                Open Follow-ups
              </p>
              <p className="mt-1 text-xl font-bold text-amber-800">
                {noteCounts.open}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-surface-muted/40 p-3">
              <p className="text-xs font-medium text-stone-500">
                Resolved Follow-ups
              </p>
              <p className="mt-1 text-xl font-bold text-emerald-700">
                {noteCounts.resolved}
              </p>
            </div>
          </div>

          {noteSuccessMessage && (
            <div
              role="status"
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
            >
              {noteSuccessMessage}
            </div>
          )}

          {updateNoteError && editingNoteId === null && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
            >
              {updateNoteError}
            </div>
          )}

          {showAddNoteForm && (
            <form
              onSubmit={handleCreateNote}
              className="rounded-xl border border-border bg-surface-muted/30 p-4 space-y-3"
              aria-label="Add customer note"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="new_note_type"
                    className="text-xs font-medium text-stone-800"
                  >
                    Note Type
                  </label>
                  <select
                    id="new_note_type"
                    value={newNoteType}
                    onChange={(e) =>
                      setNewNoteType(e.target.value as VendorCrmNoteType)
                    }
                    className="h-10 rounded-xl border border-border bg-surface px-3 text-sm"
                  >
                    {NOTE_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="new_followup_status"
                    className="text-xs font-medium text-stone-800"
                  >
                    Follow-up Status
                  </label>
                  <select
                    id="new_followup_status"
                    value={newFollowUpStatus}
                    onChange={(e) =>
                      setNewFollowUpStatus(
                        e.target.value as VendorCrmFollowUpStatus
                      )
                    }
                    className="h-10 rounded-xl border border-border bg-surface px-3 text-sm"
                  >
                    {FOLLOW_UP_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="new_note_subscription"
                    className="text-xs font-medium text-stone-800"
                  >
                    Associated Subscription (Optional)
                  </label>
                  <select
                    id="new_note_subscription"
                    value={newSubscriptionId}
                    onChange={(e) => setNewSubscriptionId(e.target.value)}
                    className="h-10 rounded-xl border border-border bg-surface px-3 text-sm"
                  >
                    <option value="">No specific subscription</option>
                    {subscriptions.map((sub) => (
                      <option key={sub.id} value={String(sub.id)}>
                        #{sub.id} — {sub.meal_plan_name} ({sub.start_date} →{" "}
                        {sub.end_date})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="new_note_text"
                    className="text-xs font-medium text-stone-800"
                  >
                    Note Text
                  </label>
                  <span className="text-[11px] text-stone-500">
                    {newNoteText.length}/{MAX_NOTE_LENGTH} characters
                  </span>
                </div>
                <textarea
                  id="new_note_text"
                  rows={3}
                  maxLength={MAX_NOTE_LENGTH}
                  value={newNoteText}
                  onChange={(e) => setNewNoteText(e.target.value)}
                  placeholder="Record customer-service context, renewal follow-up, or issue details..."
                  className="w-full rounded-xl border border-border bg-surface p-3 text-sm text-foreground placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand"
                />
              </div>

              {createNoteError && (
                <p role="alert" className="text-xs font-medium text-red-600">
                  {createNoteError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={submittingNote}
                  onClick={() => {
                    setShowAddNoteForm(false);
                    setCreateNoteError(null);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={submittingNote}
                >
                  {submittingNote ? "Saving..." : "Save Note"}
                </Button>
              </div>
            </form>
          )}

          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Filter customer notes by follow-up status"
          >
            {NOTE_FILTER_TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setNoteFilter(tab.value)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  noteFilter === tab.value
                    ? "bg-brand text-white"
                    : "border border-border bg-surface text-stone-600 hover:bg-surface-muted"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {filteredNotes.length === 0 ? (
            noteCounts.total === 0 ? (
              <EmptyState
                title="No notes yet"
                description="Add a vendor-private note to track service context or renewal follow-ups for this customer."
                icon={<StickyNote className="h-6 w-6" />}
              />
            ) : noteFilter === "open" ? (
              <EmptyState
                title="No open follow-ups"
                description="All follow-ups for this customer are currently resolved or marked as no follow-up."
              />
            ) : noteFilter === "resolved" ? (
              <EmptyState
                title="No resolved follow-ups"
                description="No notes for this customer are marked as resolved."
              />
            ) : (
              <EmptyState
                title="No notes matching the selected filter"
                description="Try selecting a different follow-up filter."
              />
            )
          ) : (
            <ul className="space-y-3">
              {filteredNotes.map((note) => {
                const linkedSub =
                  note.subscription_id !== null
                    ? subscriptionById.get(note.subscription_id)
                    : undefined;
                const isEditing = editingNoteId === note.id;
                const isBusy = updatingNoteId === note.id;
                const hasBeenUpdated = note.updated_at !== note.created_at;

                return (
                  <li
                    key={note.id}
                    className="rounded-xl border border-border bg-surface p-4 space-y-3"
                  >
                    {isEditing ? (
                      <form
                        onSubmit={(e) => handleSaveEditedNote(e, note.id)}
                        className="space-y-3"
                        aria-label={`Edit note ${note.id}`}
                      >
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div className="flex flex-col gap-1.5">
                            <label
                              htmlFor={`edit_note_type_${note.id}`}
                              className="text-xs font-medium text-stone-800"
                            >
                              Note Type
                            </label>
                            <select
                              id={`edit_note_type_${note.id}`}
                              value={editNoteType}
                              onChange={(e) =>
                                setEditNoteType(
                                  e.target.value as VendorCrmNoteType
                                )
                              }
                              className="h-10 rounded-xl border border-border bg-surface px-3 text-sm"
                            >
                              {NOTE_TYPE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="flex flex-col gap-1.5">
                            <label
                              htmlFor={`edit_followup_status_${note.id}`}
                              className="text-xs font-medium text-stone-800"
                            >
                              Follow-up Status
                            </label>
                            <select
                              id={`edit_followup_status_${note.id}`}
                              value={editFollowUpStatus}
                              onChange={(e) =>
                                setEditFollowUpStatus(
                                  e.target.value as VendorCrmFollowUpStatus
                                )
                              }
                              className="h-10 rounded-xl border border-border bg-surface px-3 text-sm"
                            >
                              {FOLLOW_UP_STATUS_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center justify-between">
                            <label
                              htmlFor={`edit_note_text_${note.id}`}
                              className="text-xs font-medium text-stone-800"
                            >
                              Note Text
                            </label>
                            <span className="text-[11px] text-stone-500">
                              {editNoteText.length}/{MAX_NOTE_LENGTH} characters
                            </span>
                          </div>
                          <textarea
                            id={`edit_note_text_${note.id}`}
                            rows={3}
                            maxLength={MAX_NOTE_LENGTH}
                            value={editNoteText}
                            onChange={(e) => setEditNoteText(e.target.value)}
                            className="w-full rounded-xl border border-border bg-surface p-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand"
                          />
                        </div>

                        {updateNoteError && (
                          <p
                            role="alert"
                            className="text-xs font-medium text-red-600"
                          >
                            {updateNoteError}
                          </p>
                        )}

                        <div className="flex flex-wrap justify-end gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => {
                              setEditingNoteId(null);
                              setUpdateNoteError(null);
                            }}
                          >
                            Cancel
                          </Button>
                          <Button
                            type="submit"
                            variant="primary"
                            size="sm"
                            disabled={isBusy}
                          >
                            {isBusy ? "Saving..." : "Save Changes"}
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {renderNoteTypeBadge(note.note_type)}
                            {renderFollowUpBadge(note.follow_up_status)}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {note.follow_up_status === "open" && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={updatingNoteId !== null}
                                onClick={() =>
                                  handleQuickFollowUpStatus(note.id, "resolved")
                                }
                                leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                              >
                                Mark Resolved
                              </Button>
                            )}
                            {note.follow_up_status === "resolved" && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={updatingNoteId !== null}
                                onClick={() =>
                                  handleQuickFollowUpStatus(note.id, "open")
                                }
                                leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                              >
                                Reopen Follow-up
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={updatingNoteId !== null}
                              onClick={() => startEditingNote(note)}
                              leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                            >
                              Edit
                            </Button>
                          </div>
                        </div>

                        <p className="text-sm text-foreground whitespace-pre-wrap">
                          {note.note_text}
                        </p>

                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-stone-500">
                          <span>Created: {formatDateTime(note.created_at)}</span>
                          {hasBeenUpdated && (
                            <span>
                              Updated: {formatDateTime(note.updated_at)}
                            </span>
                          )}
                          {note.subscription_id !== null && (
                            <span className="font-medium text-stone-700">
                              {linkedSub
                                ? `Subscription #${linkedSub.id} (${linkedSub.meal_plan_name}, ${linkedSub.start_date} → ${linkedSub.end_date})`
                                : `Subscription #${note.subscription_id}`}
                            </span>
                          )}
                        </div>
                      </>
                    )}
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

export default function VendorCustomerDetailPage() {
  return (
    <Suspense
      fallback={<LoadingState message="Loading customer 360° profile..." />}
    >
      <VendorProtectedRoute>
        <VendorShell pageTitle="Customer Profile">
          <VendorCustomerDetailContent />
        </VendorShell>
      </VendorProtectedRoute>
    </Suspense>
  );
}
