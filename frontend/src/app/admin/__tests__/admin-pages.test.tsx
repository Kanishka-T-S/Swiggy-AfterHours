import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminAuditContent } from "@/app/admin/audit/page";
import AdminDashboardPage from "@/app/admin/dashboard/page";
import { AdminAuthContext } from "@/features/admin-auth/admin-auth-context";
import { ApiError } from "@/lib/api-client";
import { adminService } from "@/services/admin-service";
import type { ReactNode } from "react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/admin/audit",
}));

function MockAdminProvider({ children }: { children: ReactNode }) {
  return (
    <AdminAuthContext.Provider
      value={{
        admin: {
          id: 1,
          name: "Test Admin",
          email: "admin@campus.edu",
          is_active: true,
          created_at: "2026-12-21T00:00:00Z",
          updated_at: "2026-12-21T00:00:00Z",
        },
        token: "test-admin-jwt",
        status: "authenticated",
        login: vi.fn(),
        logout: vi.fn(),
        refreshProfile: vi.fn(),
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
}

describe("Admin Portal Page States", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders empty, error, and populated states on /admin/audit", async () => {
    const spy = vi.spyOn(adminService, "listAuditLogs").mockResolvedValueOnce([]);

    const { rerender } = render(
      <MockAdminProvider>
        <AdminAuditContent />
      </MockAdminProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("No audit logs recorded")).toBeInTheDocument();
    });

    spy.mockRejectedValueOnce(new ApiError(500, "Audit service unavailable"));
    rerender(
      <MockAdminProvider>
        <AdminAuditContent />
      </MockAdminProvider>
    );
    screen.getByRole("button", { name: /refresh/i }).click();

    await waitFor(() => {
      expect(
        screen.getByText("Audit service unavailable")
      ).toBeInTheDocument();
    });

    spy.mockResolvedValueOnce([
      {
        id: 42,
        admin_id: 1,
        action: "subscription_status_updated",
        target_type: "subscription",
        target_id: 9,
        details: "status changed from active to paused",
        created_at: "2026-12-21T06:00:00Z",
      },
    ]);
    screen.getByRole("button", { name: /try again/i }).click();

    await waitFor(() => {
      expect(screen.getByText("#42")).toBeInTheDocument();
      expect(screen.getByText(/subscription #9/i)).toBeInTheDocument();
      expect(
        screen.getByText("status changed from active to paused")
      ).toBeInTheDocument();
    });
  });

  it("renders dashboard summary metrics from backend", async () => {
    vi.spyOn(adminService, "getDashboardSummary").mockResolvedValue({
      campus_date_ist: "2026-12-21",
      total_students: 25,
      active_students: 22,
      inactive_students: 3,
      total_vendors: 5,
      active_vendors: 4,
      inactive_vendors: 1,
      active_subscriptions: 18,
      today_scheduled_meals: 12,
      today_collected_meals: 8,
      today_pending_collections: 12,
      today_cancelled_meals: 1,
      today_missed_meals: 0,
      recent_subscriptions: [],
      recent_students: [],
      recent_vendors: [],
    });

    render(
      <MockAdminProvider>
        <AdminDashboardPage />
      </MockAdminProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("25")).toBeInTheDocument();
      expect(screen.getByText("18")).toBeInTheDocument();
      expect(screen.getByText("No subscriptions yet")).toBeInTheDocument();
    });
  });
});
