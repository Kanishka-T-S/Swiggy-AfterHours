import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "@/lib/api-client";
import { adminService } from "@/services/admin-service";

describe("adminService", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("passes authScope='admin' and token on all authenticated requests", async () => {
    const getSpy = vi.spyOn(apiClient, "get").mockResolvedValue({});
    const patchSpy = vi.spyOn(apiClient, "patch").mockResolvedValue({});

    await adminService.getMe("adm-jwt");
    expect(getSpy).toHaveBeenCalledWith("/api/v1/admin/me", {
      token: "adm-jwt",
      authScope: "admin",
    });

    await adminService.getDashboardSummary("adm-jwt");
    expect(getSpy).toHaveBeenCalledWith("/api/v1/admin/dashboard/summary", {
      token: "adm-jwt",
      authScope: "admin",
    });

    await adminService.listStudents("adm-jwt", {
      search: "Aarav",
      is_active: true,
      skip: 10,
      limit: 20,
    });
    expect(getSpy).toHaveBeenCalledWith(
      "/api/v1/admin/students?search=Aarav&is_active=true&skip=10&limit=20",
      { token: "adm-jwt", authScope: "admin" }
    );

    await adminService.updateStudentStatus("adm-jwt", 7, false);
    expect(patchSpy).toHaveBeenCalledWith(
      "/api/v1/admin/students/7/status",
      { is_active: false },
      { token: "adm-jwt", authScope: "admin" }
    );

    await adminService.updateSubscriptionStatus("adm-jwt", 12, {
      status: "paused",
      reason: "Semester break",
    });
    expect(patchSpy).toHaveBeenCalledWith(
      "/api/v1/admin/subscriptions/12/status",
      { status: "paused", reason: "Semester break" },
      { token: "adm-jwt", authScope: "admin" }
    );

    await adminService.listAuditLogs("adm-jwt", { skip: 0, limit: 21 });
    expect(getSpy).toHaveBeenCalledWith(
      "/api/v1/admin/audit/logs?skip=0&limit=21",
      { token: "adm-jwt", authScope: "admin" }
    );
  });
});
