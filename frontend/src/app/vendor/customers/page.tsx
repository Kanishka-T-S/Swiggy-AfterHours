"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  FilterX,
  Search,
  Users,
  X,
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
import type {
  MealPlan,
  SubscriptionStatus,
  VendorCrmCustomerSegment,
  VendorCrmSortBy,
  VendorCustomerDirectoryItem,
  VendorCustomerDirectoryResponse,
} from "@/types/api";

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;

const SEGMENT_OPTIONS: { value: VendorCrmCustomerSegment; label: string }[] = [
  { value: "all", label: "All Segments" },
  { value: "active", label: "Active" },
  { value: "expiring_soon", label: "Expiring Soon (≤ 3 days)" },
  { value: "paused", label: "Paused" },
  { value: "cancelled_or_expired", label: "Cancelled / Expired" },
  { value: "pending_payment", label: "Pending Payment" },
];

const STATUS_OPTIONS: { value: "" | SubscriptionStatus; label: string }[] = [
  { value: "", label: "All Primary Statuses" },
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "cancelled", label: "Cancelled" },
  { value: "expired", label: "Expired" },
  { value: "pending_payment", label: "Pending Payment" },
];

const SORT_OPTIONS: { value: VendorCrmSortBy; label: string }[] = [
  { value: "urgency", label: "Urgency (Expiring Soonest)" },
  { value: "recent", label: "Recently Subscribed" },
  { value: "name", label: "Student Name (A–Z)" },
  { value: "collections", label: "Most Collected Meals" },
];

function renderUrgencyBadge(item: VendorCustomerDirectoryItem) {
  if (item.days_until_expiry === null) {
    return null;
  }
  if (item.days_until_expiry < 0) {
    return (
      <span className="inline-flex items-center rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-700">
        Ended {Math.abs(item.days_until_expiry)}d ago
      </span>
    );
  }
  if (item.days_until_expiry === 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700">
        <AlertCircle className="h-3 w-3" aria-hidden="true" />
        Expires today
      </span>
    );
  }
  if (item.days_until_expiry <= 3) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
        <AlertCircle className="h-3 w-3" aria-hidden="true" />
        Expires in {item.days_until_expiry}d
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
      {item.days_until_expiry}d left
    </span>
  );
}

export function VendorCustomersContent() {
  const { accessToken, vendor } = useVendorAuth();

  const [data, setData] = useState<VendorCustomerDirectoryResponse | null>(null);
  const [mealPlans, setMealPlans] = useState<MealPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [segment, setSegment] = useState<VendorCrmCustomerSegment>("all");
  const [statusFilter, setStatusFilter] = useState<"" | SubscriptionStatus>("");
  const [mealPlanId, setMealPlanId] = useState("");
  const [sortBy, setSortBy] = useState<VendorCrmSortBy>("urgency");
  const [page, setPage] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchInput.trim();
      setDebouncedSearch((prev) => {
        if (prev !== trimmed) {
          setPage(0);
        }
        return trimmed;
      });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    async function loadPlans() {
      try {
        const plans = await vendorService.listVendorMealPlans(
          accessToken ?? "",
          100
        );
        if (!active) return;
        const ownPlans = vendor?.id
          ? plans.filter((p) => p.vendor_id === vendor.id)
          : plans;
        setMealPlans(ownPlans);
      } catch {
        // Non-blocking: directory works even if meal plan dropdown fails to load.
      }
    }
    void loadPlans();
    return () => {
      active = false;
    };
  }, [accessToken, vendor?.id]);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;

    async function loadCustomers() {
      setRefreshing(true);
      setError(null);
      try {
        const parsedPlanId = mealPlanId ? Number(mealPlanId) : undefined;
        const res = await vendorService.getCustomers(accessToken ?? "", {
          search: debouncedSearch || undefined,
          segment,
          status: statusFilter || undefined,
          meal_plan_id:
            parsedPlanId && !Number.isNaN(parsedPlanId)
              ? parsedPlanId
              : undefined,
          sort_by: sortBy,
          skip: page * PAGE_SIZE,
          limit: PAGE_SIZE,
        });
        if (!active) return;
        setData(res);
        setError(null);
      } catch (err) {
        if (!active) return;
        setData(null);
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load subscriber directory."
        );
      } finally {
        if (active) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    }

    void loadCustomers();
    return () => {
      active = false;
    };
  }, [
    accessToken,
    debouncedSearch,
    segment,
    statusFilter,
    mealPlanId,
    sortBy,
    page,
    reloadTick,
  ]);

  const retryLoad = useCallback(() => {
    setError(null);
    setLoading((prev) => prev || data === null);
    setReloadTick((prev) => prev + 1);
  }, [data]);

  const clearSearch = useCallback(() => {
    setSearchInput("");
    setDebouncedSearch("");
    setPage(0);
  }, []);

  const clearAllFilters = useCallback(() => {
    setSearchInput("");
    setDebouncedSearch("");
    setSegment("all");
    setStatusFilter("");
    setMealPlanId("");
    setSortBy("urgency");
    setPage(0);
  }, []);

  const hasActiveFilters = useMemo(() => {
    return (
      debouncedSearch.length > 0 ||
      segment !== "all" ||
      statusFilter !== "" ||
      mealPlanId !== ""
    );
  }, [debouncedSearch, segment, statusFilter, mealPlanId]);

  const activeFilterLabels = useMemo(() => {
    const labels: string[] = [];
    if (debouncedSearch) labels.push(`Search: "${debouncedSearch}"`);
    if (segment !== "all") {
      const segLabel =
        SEGMENT_OPTIONS.find((s) => s.value === segment)?.label ?? segment;
      labels.push(`Segment: ${segLabel}`);
    }
    if (statusFilter) {
      const stLabel =
        STATUS_OPTIONS.find((s) => s.value === statusFilter)?.label ??
        statusFilter;
      labels.push(`Primary Status: ${stLabel}`);
    }
    if (mealPlanId) {
      const planName =
        mealPlans.find((p) => String(p.id) === mealPlanId)?.name ??
        `Plan #${mealPlanId}`;
      labels.push(`Plan: ${planName}`);
    }
    return labels;
  }, [debouncedSearch, segment, statusFilter, mealPlanId, mealPlans]);

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasPrev = page > 0;
  const hasNext = (page + 1) * PAGE_SIZE < total;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-stone-500">
          View your meal subscription customers, active plans, upcoming expiries,
          and meal collection activity.
        </p>
        {data !== null && (
          <div className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-medium text-stone-700">
            <Users className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
            <span>
              {total} {total === 1 ? "subscriber" : "subscribers"}
            </span>
          </div>
        )}
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Search &amp; Filter Subscribers</CardTitle>
              <CardDescription>
                Segment and status filters match each subscriber&apos;s primary
                subscription selected by the backend.
              </CardDescription>
            </div>
            {hasActiveFilters && (
              <Button
                variant="outline"
                size="sm"
                onClick={clearAllFilters}
                leftIcon={<FilterX className="h-3.5 w-3.5" />}
              >
                Clear All Filters
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative">
              <Input
                id="crm_search"
                label="Search Name or Reg No"
                placeholder="e.g., Aarav or 23BCE1001"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                leftIcon={<Search className="h-4 w-4" />}
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={clearSearch}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-[34px] rounded-md p-1 text-stone-400 hover:bg-surface-muted hover:text-stone-700 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="crm_segment"
                className="text-sm font-medium text-stone-800"
              >
                Segment
              </label>
              <select
                id="crm_segment"
                value={segment}
                onChange={(e) => {
                  setSegment(e.target.value as VendorCrmCustomerSegment);
                  setPage(0);
                }}
                className="h-10 rounded-xl border border-border bg-surface px-3 text-sm"
              >
                {SEGMENT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="crm_status"
                className="text-sm font-medium text-stone-800"
              >
                Primary Status
              </label>
              <select
                id="crm_status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as "" | SubscriptionStatus);
                  setPage(0);
                }}
                className="h-10 rounded-xl border border-border bg-surface px-3 text-sm"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value || "all"} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="crm_meal_plan"
                className="text-sm font-medium text-stone-800"
              >
                Meal Plan
              </label>
              <select
                id="crm_meal_plan"
                value={mealPlanId}
                onChange={(e) => {
                  setMealPlanId(e.target.value);
                  setPage(0);
                }}
                className="h-10 rounded-xl border border-border bg-surface px-3 text-sm"
              >
                <option value="">All Meal Plans</option>
                {mealPlans.map((plan) => (
                  <option key={plan.id} value={String(plan.id)}>
                    {plan.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="crm_sort_by"
                className="text-sm font-medium text-stone-800"
              >
                Sort By
              </label>
              <select
                id="crm_sort_by"
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as VendorCrmSortBy);
                  setPage(0);
                }}
                className="h-10 rounded-xl border border-border bg-surface px-3 text-sm"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {activeFilterLabels.length > 0 && (
            <div
              className="flex flex-wrap items-center gap-2 pt-1"
              aria-label="Active filters"
            >
              <span className="text-xs font-medium text-stone-500">
                Active filters:
              </span>
              {activeFilterLabels.map((label) => (
                <span
                  key={label}
                  className="inline-flex items-center rounded-lg bg-brand-soft px-2.5 py-0.5 text-xs font-medium text-orange-800"
                >
                  {label}
                </span>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Subscriber Directory</CardTitle>
            <CardDescription>
              {data !== null
                ? `Showing ${items.length} of ${total} subscribers • Page ${page + 1} of ${totalPages} (${PAGE_SIZE} per page)`
                : "Loading subscribers..."}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            {refreshing && !loading && (
              <span className="text-xs text-stone-500" aria-live="polite">
                Refreshing...
              </span>
            )}
            <Button
              variant="outline"
              size="sm"
              disabled={!hasPrev || refreshing}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              leftIcon={<ChevronLeft className="h-4 w-4" />}
            >
              Prev
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!hasNext || refreshing}
              onClick={() => setPage((p) => p + 1)}
              rightIcon={<ChevronRight className="h-4 w-4" />}
            >
              Next
            </Button>
          </div>
        </CardHeader>

        <CardContent>
          {loading && data === null ? (
            <LoadingState message="Loading subscriber directory..." />
          ) : error ? (
            <ErrorState
              title="Could not load subscribers"
              message={error}
              onRetry={retryLoad}
            />
          ) : items.length === 0 && page > 0 && total > 0 ? (
            <EmptyState
              title="This page has no subscribers"
              description="The subscriber list changed while viewing this page. Return to the first page to see updated results."
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage(0)}
                >
                  Go to First Page
                </Button>
              }
            />
          ) : items.length === 0 ? (
            hasActiveFilters ? (
              <EmptyState
                title="No matching subscribers"
                description="No subscribers match your current search or filter criteria."
                icon={<Users className="h-6 w-6" />}
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    {debouncedSearch && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={clearSearch}
                      >
                        Clear Search
                      </Button>
                    )}
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={clearAllFilters}
                    >
                      Clear All Filters
                    </Button>
                  </div>
                }
              />
            ) : (
              <EmptyState
                title="No subscribers yet"
                description="Students who subscribe to your meal plans will appear here."
                icon={<Users className="h-6 w-6" />}
              />
            )
          ) : (
            <>
              {/* Desktop horizontal-scroll table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                      <th className="py-2.5 pr-4">Subscriber</th>
                      <th className="py-2.5 pr-4">Reg No</th>
                      <th className="py-2.5 pr-4">Primary Plan</th>
                      <th className="py-2.5 pr-4">Status</th>
                      <th className="py-2.5 pr-4">Period &amp; Urgency</th>
                      <th className="py-2.5 pr-4 text-right">Scheduled</th>
                      <th className="py-2.5 pr-4 text-right">Collected</th>
                      <th className="py-2.5 pr-4 text-right">Follow-ups</th>
                      <th className="py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-sm">
                    {items.map((item) => (
                      <tr
                        key={item.student_id}
                        className="hover:bg-surface-muted/50 transition-colors"
                      >
                        <td className="py-3 pr-4">
                          <div className="font-semibold text-foreground">
                            {item.student_name}
                          </div>
                          <div className="text-xs text-stone-500">
                            {item.department} • Year {item.year_of_study}
                            {!item.is_student_active && (
                              <span className="ml-1.5 text-red-600 font-medium">
                                (Account inactive)
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs text-stone-700">
                          {item.registration_number}
                        </td>
                        <td className="py-3 pr-4">
                          <div className="font-medium text-foreground">
                            {item.current_plan_name}
                          </div>
                          {item.total_subscriptions_count > 1 && (
                            <div className="text-[11px] text-stone-500">
                              {item.total_subscriptions_count} total subscriptions
                            </div>
                          )}
                        </td>
                        <td className="py-3 pr-4">
                          <StatusBadge status={item.subscription_status} />
                        </td>
                        <td className="py-3 pr-4">
                          <div className="text-xs text-stone-600 whitespace-nowrap">
                            {item.start_date} → {item.end_date}
                          </div>
                          <div className="mt-1">{renderUrgencyBadge(item)}</div>
                        </td>
                        <td className="py-3 pr-4 text-right font-medium text-stone-700">
                          {item.scheduled_count}
                        </td>
                        <td className="py-3 pr-4 text-right font-medium text-stone-700">
                          {item.collected_count}
                        </td>
                        <td className="py-3 pr-4 text-right">
                          {item.open_follow_up_notes_count > 0 ? (
                            <span className="inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">
                              {item.open_follow_up_notes_count} open
                            </span>
                          ) : (
                            <span className="text-xs text-stone-400">0</span>
                          )}
                        </td>
                        <td className="py-3 text-right">
                          <Link
                            href={`/vendor/customers/${item.student_id}`}
                            className="inline-flex items-center justify-center rounded-lg border border-border bg-surface px-3 h-8 text-xs font-medium text-foreground hover:bg-surface-muted transition-colors"
                          >
                            View Customer
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile responsive cards */}
              <ul className="md:hidden divide-y divide-border">
                {items.map((item) => (
                  <li key={item.student_id} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          {item.student_name}
                        </p>
                        <p className="text-xs text-stone-500">
                          <span className="font-mono">
                            {item.registration_number}
                          </span>{" "}
                          • {item.department} • Year {item.year_of_study}
                        </p>
                      </div>
                      <StatusBadge status={item.subscription_status} />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
                      <span className="font-medium text-foreground">
                        {item.current_plan_name}
                      </span>
                      <span>•</span>
                      <span>
                        {item.start_date} → {item.end_date}
                      </span>
                      {renderUrgencyBadge(item)}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap gap-3 text-xs text-stone-600">
                        <span>Scheduled: {item.scheduled_count}</span>
                        <span>Collected: {item.collected_count}</span>
                        <span>
                          Open follow-ups: {item.open_follow_up_notes_count}
                        </span>
                      </div>
                      <Link
                        href={`/vendor/customers/${item.student_id}`}
                        className="inline-flex items-center justify-center rounded-lg border border-border bg-surface px-3 h-8 text-xs font-medium text-foreground hover:bg-surface-muted transition-colors"
                      >
                        View Customer
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function VendorCustomersPage() {
  return (
    <VendorProtectedRoute>
      <VendorShell pageTitle="Subscribers">
        <VendorCustomersContent />
      </VendorShell>
    </VendorProtectedRoute>
  );
}
