"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Ban,
  Eye,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Search,
  ShieldAlert,
} from "lucide-react";
import { AdminShell } from "@/components/admin/admin-shell";
import {
  Button,
  Card,
  CardContent,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Modal,
  StatusBadge,
} from "@/components/ui";
import { AdminProtectedRoute } from "@/features/admin-auth/admin-protected-route";
import { useAdminAuth } from "@/hooks/use-admin-auth";
import { ApiError } from "@/lib/api-client";
import { adminService } from "@/services/admin-service";
import type {
  AdminSubscriptionDetailResponse,
  AdminSubscriptionListItem,
} from "@/types/api";

function formatINR(value: string | number): string {
  const num = typeof value === "number" ? value : Number(value);
  if (Number.isNaN(num)) return "₹0.00";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(num);
}

interface PendingTransition {
  sub: AdminSubscriptionListItem;
  targetStatus: "active" | "paused" | "cancelled";
}

function AdminSubscriptionsContent() {
  const { token } = useAdminAuth();

  const [subscriptions, setSubscriptions] = useState<
    AdminSubscriptionListItem[]
  >([]);
  const [total, setTotal] = useState(0);
  const [skip, setSkip] = useState(0);
  const [limit, setLimit] = useState(20);

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [mealTypeFilter, setMealTypeFilter] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] =
    useState<AdminSubscriptionDetailResponse | null>(null);

  const [pendingTransition, setPendingTransition] =
    useState<PendingTransition | null>(null);
  const [transitionReason, setTransitionReason] = useState("");
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const loadSubscriptions = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await adminService.listSubscriptions(token, {
        search: searchQuery || undefined,
        status: statusFilter === "all" ? undefined : statusFilter,
        meal_type: mealTypeFilter === "all" ? undefined : mealTypeFilter,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
        skip,
        limit,
      });
      setSubscriptions(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to load subscriptions."
      );
    } finally {
      setLoading(false);
    }
  }, [
    token,
    searchQuery,
    statusFilter,
    mealTypeFilter,
    fromDate,
    toDate,
    skip,
    limit,
  ]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        void loadSubscriptions();
      }
    });
    return () => {
      active = false;
    };
  }, [loadSubscriptions]);

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSkip(0);
    setSearchQuery(searchInput.trim());
  };

  const openDetail = async (subId: number) => {
    if (!token) return;
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailError(null);
    setSelectedDetail(null);
    try {
      const data = await adminService.getSubscriptionDetail(token, subId);
      setSelectedDetail(data);
    } catch (err) {
      setDetailError(
        err instanceof ApiError
          ? err.message
          : "Failed to load subscription details."
      );
    } finally {
      setDetailLoading(false);
    }
  };

  const handleConfirmTransition = async () => {
    if (!token || !pendingTransition) return;
    setUpdatingStatus(true);
    setActionMessage(null);
    try {
      const updated = await adminService.updateSubscriptionStatus(
        token,
        pendingTransition.sub.id,
        {
          status: pendingTransition.targetStatus,
          reason: transitionReason.trim() || undefined,
        }
      );
      setActionMessage(
        `Subscription #${updated.id} status updated to ${updated.status}.`
      );
      setPendingTransition(null);
      setTransitionReason("");
      await loadSubscriptions();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to update subscription status."
      );
      setPendingTransition(null);
      setTransitionReason("");
    } finally {
      setUpdatingStatus(false);
    }
  };

  const startIndex = total === 0 ? 0 : skip + 1;
  const endIndex = Math.min(skip + subscriptions.length, total);

  return (
    <AdminShell
      title="Subscription Management"
      subtitle="Search, inspect, and manage student meal plan subscriptions"
    >
      <div className="space-y-5">
        {actionMessage && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {actionMessage}
          </div>
        )}

        <Card>
          <CardContent className="p-4 sm:p-5">
            <form
              onSubmit={handleFilterSubmit}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
            >
              <div className="lg:col-span-2">
                <label
                  htmlFor="sub-search"
                  className="block text-xs font-medium text-neutral-600 mb-1"
                >
                  Search
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
                  <Input
                    id="sub-search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Student name, reg. no, or ID..."
                    className="pl-9"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="sub-status-filter"
                  className="block text-xs font-medium text-neutral-600 mb-1"
                >
                  Status
                </label>
                <select
                  id="sub-status-filter"
                  value={statusFilter}
                  onChange={(e) => {
                    setSkip(0);
                    setStatusFilter(e.target.value);
                  }}
                  className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-sm text-neutral-900 focus:border-[#FC8019] focus:outline-none"
                >
                  <option value="all">All statuses</option>
                  <option value="active">Active</option>
                  <option value="upcoming">Upcoming</option>
                  <option value="paused">Paused</option>
                  <option value="cancelled">Cancelled</option>
                  <option value="expired">Expired</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="sub-meal-type-filter"
                  className="block text-xs font-medium text-neutral-600 mb-1"
                >
                  Meal Type
                </label>
                <select
                  id="sub-meal-type-filter"
                  value={mealTypeFilter}
                  onChange={(e) => {
                    setSkip(0);
                    setMealTypeFilter(e.target.value);
                  }}
                  className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-sm text-neutral-900 focus:border-[#FC8019] focus:outline-none"
                >
                  <option value="all">All meal types</option>
                  <option value="breakfast">Breakfast</option>
                  <option value="lunch">Lunch</option>
                  <option value="dinner">Dinner</option>
                  <option value="snacks">Snacks</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="sub-from-date"
                  className="block text-xs font-medium text-neutral-600 mb-1"
                >
                  Start From
                </label>
                <Input
                  id="sub-from-date"
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    setSkip(0);
                    setFromDate(e.target.value);
                  }}
                />
              </div>

              <div className="flex gap-2">
                <div className="flex-1">
                  <label
                    htmlFor="sub-to-date"
                    className="block text-xs font-medium text-neutral-600 mb-1"
                  >
                    End To
                  </label>
                  <Input
                    id="sub-to-date"
                    type="date"
                    value={toDate}
                    onChange={(e) => {
                      setSkip(0);
                      setToDate(e.target.value);
                    }}
                  />
                </div>
                <div className="self-end flex gap-1.5">
                  <Button type="submit">Apply</Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={loadSubscriptions}
                    aria-label="Refresh subscriptions"
                  >
                    <RefreshCw className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>

        {loading && subscriptions.length === 0 ? (
          <LoadingState message="Loading subscriptions..." />
        ) : error ? (
          <ErrorState message={error} onRetry={loadSubscriptions} />
        ) : subscriptions.length === 0 ? (
          <EmptyState
            title="No subscriptions found"
            description="No meal subscriptions match the selected filters."
          />
        ) : (
          <Card>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200 bg-[#FAF7F4] text-xs font-semibold uppercase tracking-wider text-neutral-500">
                    <th className="px-4 py-3">ID</th>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Plan & Meals</th>
                    <th className="px-4 py-3">Dates</th>
                    <th className="px-4 py-3">Price</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-sm">
                  {subscriptions.map((sub) => (
                    <tr key={sub.id} className="hover:bg-neutral-50/70">
                      <td className="px-4 py-3 font-mono text-xs text-neutral-600">
                        #{sub.id}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-neutral-900">
                          {sub.student_name}
                        </p>
                        <p className="text-xs font-mono text-neutral-500">
                          {sub.student_registration_number}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-neutral-900">
                          {sub.meal_plan_name}
                        </p>
                        <p className="text-xs text-neutral-500 capitalize">
                          {sub.selected_meal_types.join(", ")} ·{" "}
                          {sub.preferred_food_format.replaceAll("_", " ")}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-neutral-700 whitespace-nowrap">
                        {sub.start_date} → {sub.end_date}
                      </td>
                      <td className="px-4 py-3 font-semibold text-neutral-900">
                        {formatINR(sub.total_price)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={sub.status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() => openDetail(sub.id)}
                          >
                            <Eye className="h-3.5 w-3.5 mr-1" />
                            View
                          </Button>
                          {sub.status === "active" && (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                setPendingTransition({
                                  sub,
                                  targetStatus: "paused",
                                })
                              }
                            >
                              <PauseCircle className="h-3.5 w-3.5 mr-1" />
                              Pause
                            </Button>
                          )}
                          {sub.status === "paused" && (
                            <Button
                              type="button"
                              size="sm"
                              variant="primary"
                              onClick={() =>
                                setPendingTransition({
                                  sub,
                                  targetStatus: "active",
                                })
                              }
                            >
                              <PlayCircle className="h-3.5 w-3.5 mr-1" />
                              Resume
                            </Button>
                          )}
                          {(sub.status === "active" ||
                            sub.status === "paused") && (
                            <Button
                              type="button"
                              size="sm"
                              variant="danger"
                              onClick={() =>
                                setPendingTransition({
                                  sub,
                                  targetStatus: "cancelled",
                                })
                              }
                            >
                              <Ban className="h-3.5 w-3.5 mr-1" />
                              Cancel
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 px-4 py-3 text-sm">
              <div className="flex items-center gap-3 text-neutral-600">
                <span>
                  Showing <strong>{startIndex}</strong>–
                  <strong>{endIndex}</strong> of <strong>{total}</strong>
                </span>
                <label htmlFor="subs-page-size" className="sr-only">
                  Rows per page
                </label>
                <select
                  id="subs-page-size"
                  value={limit}
                  onChange={(e) => {
                    setSkip(0);
                    setLimit(Number(e.target.value));
                  }}
                  className="rounded-lg border border-neutral-200 bg-white px-2 py-1 text-xs"
                >
                  <option value={10}>10 / page</option>
                  <option value={20}>20 / page</option>
                  <option value={50}>50 / page</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={skip === 0}
                  onClick={() => setSkip(Math.max(0, skip - limit))}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={skip + limit >= total}
                  onClick={() => setSkip(skip + limit)}
                >
                  Next
                </Button>
              </div>
            </div>
          </Card>
        )}
      </div>

      {/* Subscription Detail Modal */}
      <Modal
        isOpen={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={
          selectedDetail
            ? `Subscription #${selectedDetail.subscription.id}`
            : "Subscription Details"
        }
      >
        {detailLoading ? (
          <LoadingState message="Loading subscription details..." />
        ) : detailError ? (
          <ErrorState message={detailError} />
        ) : selectedDetail ? (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#FAF7F4] p-4">
              <div>
                <p className="text-xs text-neutral-500">Student</p>
                <p className="font-semibold text-neutral-900">
                  {selectedDetail.student.name}
                </p>
                <p className="text-xs text-neutral-500">
                  {selectedDetail.student.registration_number}
                </p>
              </div>
              <div>
                <p className="text-xs text-neutral-500">Plan</p>
                <p className="font-semibold text-neutral-900">
                  {selectedDetail.meal_plan_name}
                </p>
                <p className="text-xs text-neutral-500">
                  {formatINR(selectedDetail.subscription.total_price)}
                </p>
              </div>
              <div>
                <p className="text-xs text-neutral-500">Period</p>
                <p className="font-semibold text-neutral-900">
                  {selectedDetail.subscription.start_date} →{" "}
                  {selectedDetail.subscription.end_date}
                </p>
              </div>
              <div>
                <p className="text-xs text-neutral-500">Preferences</p>
                <p className="font-semibold text-neutral-900 capitalize">
                  {selectedDetail.subscription.selected_meal_types.join(", ")} ·{" "}
                  {selectedDetail.subscription.preferred_food_format.replaceAll(
                    "_",
                    " "
                  )}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2 text-center">
              {(["scheduled", "collected", "cancelled", "missed"] as const).map(
                (key) => (
                  <div
                    key={key}
                    className="rounded-lg border border-neutral-200 p-2"
                  >
                    <p className="text-[11px] capitalize text-neutral-500">
                      {key}
                    </p>
                    <p className="font-bold text-neutral-900">
                      {selectedDetail.schedule_summary[key] ?? 0}
                    </p>
                  </div>
                )
              )}
            </div>

            <div>
              <h3 className="font-semibold text-neutral-900 mb-2">
                Associated Schedules ({selectedDetail.recent_schedules.length})
              </h3>
              {selectedDetail.recent_schedules.length === 0 ? (
                <p className="text-xs text-neutral-500">
                  No meal schedules generated for this subscription yet.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {selectedDetail.recent_schedules.map((sched) => (
                    <div
                      key={sched.id}
                      className="flex items-center justify-between rounded-lg border border-neutral-100 bg-neutral-50 px-3 py-2 text-xs"
                    >
                      <span className="capitalize">
                        {sched.scheduled_date} · {sched.meal_type}
                      </span>
                      <StatusBadge status={sched.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Confirm Subscription Status Transition Modal */}
      <Modal
        isOpen={Boolean(pendingTransition)}
        onClose={() => !updatingStatus && setPendingTransition(null)}
        title="Confirm Subscription Status Change"
      >
        {pendingTransition && (
          <div className="space-y-4 text-sm">
            <div className="flex items-start gap-3 rounded-xl bg-amber-50 border border-amber-200 p-3 text-amber-900">
              <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5 text-amber-600" />
              <div className="space-y-1">
                <p>
                  Update Subscription{" "}
                  <strong>#{pendingTransition.sub.id}</strong> (
                  {pendingTransition.sub.student_name}) from{" "}
                  <strong>{pendingTransition.sub.status}</strong> to{" "}
                  <strong>{pendingTransition.targetStatus}</strong>?
                </p>
                {pendingTransition.targetStatus === "cancelled" && (
                  <p className="text-xs">
                    Note: Cancelling a subscription is permanent and does not
                    issue automatic wallet credits or refunds.
                  </p>
                )}
              </div>
            </div>

            <div>
              <label
                htmlFor="sub-transition-reason"
                className="block text-xs font-medium text-neutral-700 mb-1"
              >
                Reason (optional, recorded in audit log)
              </label>
              <Input
                id="sub-transition-reason"
                maxLength={300}
                value={transitionReason}
                onChange={(e) => setTransitionReason(e.target.value)}
                placeholder="e.g. Student requested semester break pause"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={updatingStatus}
                onClick={() => {
                  setPendingTransition(null);
                  setTransitionReason("");
                }}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant={
                  pendingTransition.targetStatus === "cancelled"
                    ? "danger"
                    : "primary"
                }
                disabled={updatingStatus}
                onClick={handleConfirmTransition}
              >
                {updatingStatus ? "Updating..." : "Confirm Change"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </AdminShell>
  );
}

export default function AdminSubscriptionsPage() {
  return (
    <AdminProtectedRoute>
      <AdminSubscriptionsContent />
    </AdminProtectedRoute>
  );
}
