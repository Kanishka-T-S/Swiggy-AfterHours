"use client";

import { useCallback, useEffect, useState } from "react";
import { Eye, RefreshCw, Search, ShieldAlert, UserCheck, UserX } from "lucide-react";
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
  AdminStudentDetailResponse,
  AdminStudentListItem,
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

function AdminStudentsContent() {
  const { token } = useAdminAuth();

  const [students, setStudents] = useState<AdminStudentListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [skip, setSkip] = useState(0);
  const [limit, setLimit] = useState(20);

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [subFilter, setSubFilter] = useState<"all" | "yes" | "no">("all");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] =
    useState<AdminStudentDetailResponse | null>(null);

  const [confirmTarget, setConfirmTarget] =
    useState<AdminStudentListItem | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const loadStudents = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await adminService.listStudents(token, {
        search: searchQuery || undefined,
        is_active:
          statusFilter === "all" ? undefined : statusFilter === "active",
        has_active_subscription:
          subFilter === "all" ? undefined : subFilter === "yes",
        skip,
        limit,
      });
      setStudents(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load students."
      );
    } finally {
      setLoading(false);
    }
  }, [token, searchQuery, statusFilter, subFilter, skip, limit]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        void loadStudents();
      }
    });
    return () => {
      active = false;
    };
  }, [loadStudents]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSkip(0);
    setSearchQuery(searchInput.trim());
  };

  const openDetail = async (studentId: number) => {
    if (!token) return;
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailError(null);
    setSelectedDetail(null);
    try {
      const data = await adminService.getStudentDetail(token, studentId);
      setSelectedDetail(data);
    } catch (err) {
      setDetailError(
        err instanceof ApiError
          ? err.message
          : "Failed to load student details."
      );
    } finally {
      setDetailLoading(false);
    }
  };

  const handleConfirmStatusToggle = async () => {
    if (!token || !confirmTarget) return;
    setUpdatingStatus(true);
    setActionMessage(null);
    try {
      const nextActive = !confirmTarget.is_active;
      const updated = await adminService.updateStudentStatus(
        token,
        confirmTarget.id,
        nextActive
      );
      setActionMessage(
        `${updated.name} has been ${
          updated.is_active ? "activated" : "deactivated"
        }.`
      );
      setConfirmTarget(null);
      await loadStudents();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to update student status."
      );
      setConfirmTarget(null);
    } finally {
      setUpdatingStatus(false);
    }
  };

  const startIndex = total === 0 ? 0 : skip + 1;
  const endIndex = Math.min(skip + students.length, total);

  return (
    <AdminShell
      title="Student Management"
      subtitle="Search, inspect, and activate or deactivate campus student accounts"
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
              onSubmit={handleSearchSubmit}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
            >
              <div className="lg:col-span-2">
                <label
                  htmlFor="student-search"
                  className="block text-xs font-medium text-neutral-600 mb-1"
                >
                  Search Students
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
                  <Input
                    id="student-search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Name, reg. number, or email..."
                    className="pl-9"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="student-status-filter"
                  className="block text-xs font-medium text-neutral-600 mb-1"
                >
                  Account Status
                </label>
                <select
                  id="student-status-filter"
                  value={statusFilter}
                  onChange={(e) => {
                    setSkip(0);
                    setStatusFilter(
                      e.target.value as "all" | "active" | "inactive"
                    );
                  }}
                  className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-sm text-neutral-900 focus:border-[#FC8019] focus:outline-none"
                >
                  <option value="all">All statuses</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="student-sub-filter"
                  className="block text-xs font-medium text-neutral-600 mb-1"
                >
                  Subscription
                </label>
                <select
                  id="student-sub-filter"
                  value={subFilter}
                  onChange={(e) => {
                    setSkip(0);
                    setSubFilter(e.target.value as "all" | "yes" | "no");
                  }}
                  className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-sm text-neutral-900 focus:border-[#FC8019] focus:outline-none"
                >
                  <option value="all">All students</option>
                  <option value="yes">Has active subscription</option>
                  <option value="no">No active subscription</option>
                </select>
              </div>

              <div className="flex gap-2">
                <Button type="submit" className="flex-1">
                  Apply
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={loadStudents}
                  aria-label="Refresh students"
                >
                  <RefreshCw className="h-4 w-4" />
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {loading && students.length === 0 ? (
          <LoadingState message="Loading students..." />
        ) : error ? (
          <ErrorState message={error} onRetry={loadStudents} />
        ) : students.length === 0 ? (
          <EmptyState
            title="No students found"
            description="Adjust your search or filter criteria to find matching students."
          />
        ) : (
          <Card>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200 bg-[#FAF7F4] text-xs font-semibold uppercase tracking-wider text-neutral-500">
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Reg. Number</th>
                    <th className="px-4 py-3">Department</th>
                    <th className="px-4 py-3">Subscription</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Registered</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-sm">
                  {students.map((stu) => (
                    <tr key={stu.id} className="hover:bg-neutral-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-neutral-900">
                          {stu.name}
                        </p>
                        <p className="text-xs text-neutral-500">{stu.email}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-neutral-700">
                        {stu.registration_number}
                      </td>
                      <td className="px-4 py-3 text-neutral-700">
                        {stu.department} (Yr {stu.year_of_study})
                      </td>
                      <td className="px-4 py-3">
                        {stu.active_subscription_count > 0 ? (
                          <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                            {stu.active_plan_name ?? "Active Plan"}
                          </span>
                        ) : (
                          <span className="text-xs text-neutral-400">None</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          status={stu.is_active ? "active" : "inactive"}
                          tone={stu.is_active ? "success" : "danger"}
                        />
                      </td>
                      <td className="px-4 py-3 text-xs text-neutral-500">
                        {new Date(stu.created_at).toLocaleDateString("en-IN")}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() => openDetail(stu.id)}
                          >
                            <Eye className="h-3.5 w-3.5 mr-1" />
                            View
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={stu.is_active ? "danger" : "primary"}
                            onClick={() => setConfirmTarget(stu)}
                          >
                            {stu.is_active ? (
                              <>
                                <UserX className="h-3.5 w-3.5 mr-1" />
                                Deactivate
                              </>
                            ) : (
                              <>
                                <UserCheck className="h-3.5 w-3.5 mr-1" />
                                Activate
                              </>
                            )}
                          </Button>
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
                <label htmlFor="students-page-size" className="sr-only">
                  Rows per page
                </label>
                <select
                  id="students-page-size"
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

      {/* Student Detail Modal */}
      <Modal
        isOpen={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={selectedDetail?.student.name ?? "Student Details"}
      >
        {detailLoading ? (
          <LoadingState message="Loading student profile..." />
        ) : detailError ? (
          <ErrorState message={detailError} />
        ) : selectedDetail ? (
          <div className="space-y-5 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#FAF7F4] p-4">
              <div>
                <p className="text-xs text-neutral-500">Registration Number</p>
                <p className="font-semibold text-neutral-900">
                  {selectedDetail.student.registration_number}
                </p>
              </div>
              <div>
                <p className="text-xs text-neutral-500">Email</p>
                <p className="font-semibold text-neutral-900 break-all">
                  {selectedDetail.student.email}
                </p>
              </div>
              <div>
                <p className="text-xs text-neutral-500">Department & Year</p>
                <p className="font-semibold text-neutral-900">
                  {selectedDetail.student.department} · Year{" "}
                  {selectedDetail.student.year_of_study}
                </p>
              </div>
              <div>
                <p className="text-xs text-neutral-500">Wallet Balance</p>
                <p className="font-bold text-[#FC8019]">
                  {formatINR(selectedDetail.wallet_balance)}
                </p>
              </div>
            </div>

            <div>
              <h3 className="font-semibold text-neutral-900 mb-2">
                Subscriptions ({selectedDetail.subscriptions.length})
              </h3>
              {selectedDetail.subscriptions.length === 0 ? (
                <p className="text-xs text-neutral-500">
                  No subscriptions recorded.
                </p>
              ) : (
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {selectedDetail.subscriptions.map((sub) => (
                    <div
                      key={sub.id}
                      className="flex items-center justify-between rounded-lg border border-neutral-200 px-3 py-2 text-xs"
                    >
                      <span>
                        #{sub.id} · {sub.start_date} → {sub.end_date} (
                        {formatINR(sub.total_price)})
                      </span>
                      <StatusBadge status={sub.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="font-semibold text-neutral-900 mb-2">
                Recent Wallet Transactions (
                {selectedDetail.recent_transactions.length})
              </h3>
              {selectedDetail.recent_transactions.length === 0 ? (
                <p className="text-xs text-neutral-500">
                  No wallet transactions yet.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {selectedDetail.recent_transactions.map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between rounded-lg border border-neutral-100 bg-neutral-50 px-3 py-2 text-xs"
                    >
                      <span className="truncate pr-2">
                        {tx.description ?? tx.transaction_type}
                      </span>
                      <span
                        className={`font-semibold ${
                          tx.direction === "credit"
                            ? "text-emerald-700"
                            : "text-neutral-800"
                        }`}
                      >
                        {tx.direction === "credit" ? "+" : "-"}
                        {formatINR(tx.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Confirm Activate/Deactivate Modal */}
      <Modal
        isOpen={Boolean(confirmTarget)}
        onClose={() => !updatingStatus && setConfirmTarget(null)}
        title={
          confirmTarget?.is_active
            ? "Deactivate Student Account"
            : "Activate Student Account"
        }
      >
        {confirmTarget && (
          <div className="space-y-4 text-sm">
            <div className="flex items-start gap-3 rounded-xl bg-amber-50 border border-amber-200 p-3 text-amber-900">
              <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5 text-amber-600" />
              <p>
                Are you sure you want to{" "}
                <strong>
                  {confirmTarget.is_active ? "deactivate" : "activate"}
                </strong>{" "}
                <strong>{confirmTarget.name}</strong> (
                {confirmTarget.registration_number})? This action is recorded in
                the admin audit log.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={updatingStatus}
                onClick={() => setConfirmTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant={confirmTarget.is_active ? "danger" : "primary"}
                disabled={updatingStatus}
                onClick={handleConfirmStatusToggle}
              >
                {updatingStatus
                  ? "Saving..."
                  : confirmTarget.is_active
                  ? "Confirm Deactivation"
                  : "Confirm Activation"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </AdminShell>
  );
}

export default function AdminStudentsPage() {
  return (
    <AdminProtectedRoute>
      <AdminStudentsContent />
    </AdminProtectedRoute>
  );
}
