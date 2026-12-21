"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { AdminShell } from "@/components/admin/admin-shell";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
} from "@/components/ui";
import { AdminProtectedRoute } from "@/features/admin-auth/admin-protected-route";
import { useAdminAuth } from "@/hooks/use-admin-auth";
import { ApiError } from "@/lib/api-client";
import { adminService } from "@/services/admin-service";
import type { AdminAuditLog } from "@/types/api";

export function AdminAuditContent() {
  const { token } = useAdminAuth();

  const [logs, setLogs] = useState<AdminAuditLog[]>([]);
  const [hasNext, setHasNext] = useState(false);
  const [skip, setSkip] = useState(0);
  const [limit, setLimit] = useState(20);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await adminService.listAuditLogs(token, {
        skip,
        limit: limit + 1,
      });
      setHasNext(res.length > limit);
      setLogs(res.slice(0, limit));
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load audit logs."
      );
    } finally {
      setLoading(false);
    }
  }, [token, skip, limit]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        void loadLogs();
      }
    });
    return () => {
      active = false;
    };
  }, [loadLogs]);

  const startIndex = logs.length === 0 ? 0 : skip + 1;
  const endIndex = skip + logs.length;

  return (
    <AdminShell
      title="Audit Logs"
      subtitle="Immutable trail of administrative status changes across students, vendors, and subscriptions"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-neutral-600 inline-flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-[#FC8019]" />
            <span>Read-only administrative audit log</span>
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={loadLogs}
            disabled={loading}
          >
            <RefreshCw
              className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`}
            />
            Refresh
          </Button>
        </div>

        {loading && logs.length === 0 ? (
          <LoadingState message="Loading audit logs..." />
        ) : error ? (
          <ErrorState message={error} onRetry={loadLogs} />
        ) : logs.length === 0 ? (
          <EmptyState
            title="No audit logs recorded"
            description="Administrative status changes will appear here automatically."
          />
        ) : (
          <Card>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200 bg-[#FAF7F4] text-xs font-semibold uppercase tracking-wider text-neutral-500">
                    <th className="px-4 py-3">ID</th>
                    <th className="px-4 py-3">Admin</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Target Entity</th>
                    <th className="px-4 py-3">Details</th>
                    <th className="px-4 py-3">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-sm">
                  {logs.map((log) => (
                    <tr key={log.id} className="hover:bg-neutral-50/70">
                      <td className="px-4 py-3 font-mono text-xs text-neutral-500">
                        #{log.id}
                      </td>
                      <td className="px-4 py-3 font-medium text-neutral-900">
                        Admin #{log.admin_id}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          status={log.action}
                          tone="brand"
                        />
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-neutral-700 capitalize">
                        {log.target_type} #{log.target_id}
                      </td>
                      <td className="px-4 py-3 text-xs text-neutral-700 max-w-md break-words">
                        {log.details ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-xs text-neutral-500 whitespace-nowrap">
                        {new Date(log.created_at).toLocaleString("en-IN")}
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
                  <strong>{endIndex}</strong>
                </span>
                <label htmlFor="audit-page-size" className="sr-only">
                  Rows per page
                </label>
                <select
                  id="audit-page-size"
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
                  disabled={!hasNext}
                  onClick={() => setSkip(skip + limit)}
                >
                  Next
                </Button>
              </div>
            </div>
          </Card>
        )}
      </div>
    </AdminShell>
  );
}

export default function AdminAuditPage() {
  return (
    <AdminProtectedRoute>
      <AdminAuditContent />
    </AdminProtectedRoute>
  );
}
