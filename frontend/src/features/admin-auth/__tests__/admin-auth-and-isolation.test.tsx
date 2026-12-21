import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAdminToken,
  getAdminToken,
  setAdminToken,
} from "@/lib/admin-token-storage";
import { apiClient, ApiError, setUnauthorizedHandler } from "@/lib/api-client";
import { AdminAuthProvider } from "@/features/admin-auth/admin-auth-context";
import { AdminProtectedRoute } from "@/features/admin-auth/admin-protected-route";
import { useAdminAuth } from "@/hooks/use-admin-auth";
import { adminService } from "@/services/admin-service";

const replaceMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: replaceMock,
    push: vi.fn(),
  }),
  usePathname: () => "/admin/dashboard",
}));

function AuthProbe() {
  const { status, admin, login, logout } = useAdminAuth();
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="admin-email">{admin?.email ?? "none"}</span>
      <button
        type="button"
        onClick={() =>
          void login({ email: "admin@campus.edu", password: "Password123!" })
        }
      >
        Login
      </button>
      <button type="button" onClick={logout}>
        Logout
      </button>
    </div>
  );
}

describe("Admin Auth & Token Isolation", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    replaceMock.mockReset();
    vi.restoreAllMocks();
    setUnauthorizedHandler(null, "student");
    setUnauthorizedHandler(null, "vendor");
    setUnauthorizedHandler(null, "admin");
  });

  it("stores admin token separately in sessionStorage", () => {
    window.sessionStorage.setItem("scfw_student_token", "stu-tok");
    window.sessionStorage.setItem("scfw_vendor_token", "ven-tok");

    setAdminToken("adm-tok-123");
    expect(getAdminToken()).toBe("adm-tok-123");
    expect(window.sessionStorage.getItem("scfw_admin_session_token")).toBe(
      "adm-tok-123"
    );

    clearAdminToken();
    expect(getAdminToken()).toBeNull();
    expect(window.sessionStorage.getItem("scfw_student_token")).toBe("stu-tok");
    expect(window.sessionStorage.getItem("scfw_vendor_token")).toBe("ven-tok");
  });

  it("isolates 401 unauthorized handlers across admin, student, and vendor scopes", async () => {
    const studentHandler = vi.fn();
    const vendorHandler = vi.fn();
    const adminHandler = vi.fn();

    setUnauthorizedHandler(studentHandler, "student");
    setUnauthorizedHandler(vendorHandler, "vendor");
    setUnauthorizedHandler(adminHandler, "admin");

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ detail: "Token expired" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      })
    );

    await expect(
      apiClient.get("/api/v1/admin/me", {
        token: "expired-admin-jwt",
        authScope: "admin",
      })
    ).rejects.toBeInstanceOf(ApiError);

    expect(adminHandler).toHaveBeenCalledTimes(1);
    expect(studentHandler).not.toHaveBeenCalled();
    expect(vendorHandler).not.toHaveBeenCalled();

    await expect(
      apiClient.get("/api/v1/students/me", {
        token: "expired-student-jwt",
        authScope: "student",
      })
    ).rejects.toBeInstanceOf(ApiError);

    expect(studentHandler).toHaveBeenCalledTimes(1);
    expect(adminHandler).toHaveBeenCalledTimes(1);
  });

  it("redirects unauthenticated users in AdminProtectedRoute", async () => {
    render(
      <AdminAuthProvider>
        <AdminProtectedRoute>
          <div>Protected Admin Content</div>
        </AdminProtectedRoute>
      </AdminAuthProvider>
    );

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/admin/login");
    });
    expect(
      screen.queryByText("Protected Admin Content")
    ).not.toBeInTheDocument();
  });

  it("hydrates authenticated admin session and clears on logout", async () => {
    setAdminToken("valid-admin-jwt");
    vi.spyOn(adminService, "getMe").mockResolvedValue({
      id: 1,
      name: "Campus Admin",
      email: "admin@campus.edu",
      is_active: true,
      created_at: "2026-12-21T00:00:00Z",
      updated_at: "2026-12-21T00:00:00Z",
    });

    render(
      <AdminAuthProvider>
        <AuthProbe />
      </AdminAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("status")).toHaveTextContent("authenticated");
    });
    expect(screen.getByTestId("admin-email")).toHaveTextContent(
      "admin@campus.edu"
    );

    screen.getByText("Logout").click();

    await waitFor(() => {
      expect(screen.getByTestId("status")).toHaveTextContent(
        "unauthenticated"
      );
    });
    expect(getAdminToken()).toBeNull();
  });
});
