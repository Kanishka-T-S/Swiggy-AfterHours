import { apiClient } from "@/lib/api-client";
import type {
  AdminAuditLog,
  AdminDashboardSummaryResponse,
  AdminLoginRequest,
  AdminStudentDetailResponse,
  AdminSubscriptionDetailResponse,
  AdminSubscriptionStatusUpdateRequest,
  AdminTokenResponse,
  AdminUser,
  AdminVendorDetailResponse,
  PaginatedAdminStudentsResponse,
  PaginatedAdminSubscriptionsResponse,
  PaginatedAdminVendorsResponse,
  Student,
  Subscription,
  Vendor,
} from "@/types/api";

export interface AdminStudentListParams {
  search?: string;
  is_active?: boolean;
  has_active_subscription?: boolean;
  skip?: number;
  limit?: number;
}

export interface AdminVendorListParams {
  search?: string;
  is_active?: boolean;
  food_category?: string;
  skip?: number;
  limit?: number;
}

export interface AdminSubscriptionListParams {
  search?: string;
  status?: string;
  meal_type?: string;
  meal_plan_id?: number;
  from_date?: string;
  to_date?: string;
  skip?: number;
  limit?: number;
}

function withQuery(
  path: string,
  params: Record<string, string | number | boolean | undefined>
): string {
  const sp = new URLSearchParams();
  for (const [key, val] of Object.entries(params)) {
    if (val !== undefined && val !== "") {
      sp.set(key, String(val));
    }
  }
  const qs = sp.toString();
  return qs ? `${path}?${qs}` : path;
}

export const adminService = {
  login(payload: AdminLoginRequest): Promise<AdminTokenResponse> {
    return apiClient.post<AdminTokenResponse>("/api/v1/admin/login", payload);
  },

  getMe(token: string): Promise<AdminUser> {
    return apiClient.get<AdminUser>("/api/v1/admin/me", {
      token,
      authScope: "admin",
    });
  },

  getDashboardSummary(token: string): Promise<AdminDashboardSummaryResponse> {
    return apiClient.get<AdminDashboardSummaryResponse>(
      "/api/v1/admin/dashboard/summary",
      {
        token,
        authScope: "admin",
      }
    );
  },

  listStudents(
    token: string,
    params: AdminStudentListParams = {}
  ): Promise<PaginatedAdminStudentsResponse> {
    return apiClient.get<PaginatedAdminStudentsResponse>(
      withQuery("/api/v1/admin/students", {
        search: params.search,
        is_active: params.is_active,
        has_active_subscription: params.has_active_subscription,
        skip: params.skip,
        limit: params.limit,
      }),
      {
        token,
        authScope: "admin",
      }
    );
  },

  getStudentDetail(
    token: string,
    studentId: number
  ): Promise<AdminStudentDetailResponse> {
    return apiClient.get<AdminStudentDetailResponse>(
      `/api/v1/admin/students/${studentId}`,
      {
        token,
        authScope: "admin",
      }
    );
  },

  updateStudentStatus(
    token: string,
    studentId: number,
    isActive: boolean
  ): Promise<Student> {
    return apiClient.patch<Student>(
      `/api/v1/admin/students/${studentId}/status`,
      { is_active: isActive },
      {
        token,
        authScope: "admin",
      }
    );
  },

  listVendors(
    token: string,
    params: AdminVendorListParams = {}
  ): Promise<PaginatedAdminVendorsResponse> {
    return apiClient.get<PaginatedAdminVendorsResponse>(
      withQuery("/api/v1/admin/vendors", {
        search: params.search,
        is_active: params.is_active,
        food_category: params.food_category,
        skip: params.skip,
        limit: params.limit,
      }),
      {
        token,
        authScope: "admin",
      }
    );
  },

  getVendorDetail(
    token: string,
    vendorId: number
  ): Promise<AdminVendorDetailResponse> {
    return apiClient.get<AdminVendorDetailResponse>(
      `/api/v1/admin/vendors/${vendorId}`,
      {
        token,
        authScope: "admin",
      }
    );
  },

  updateVendorStatus(
    token: string,
    vendorId: number,
    isActive: boolean
  ): Promise<Vendor> {
    return apiClient.patch<Vendor>(
      `/api/v1/admin/vendors/${vendorId}/status`,
      { is_active: isActive },
      {
        token,
        authScope: "admin",
      }
    );
  },

  listSubscriptions(
    token: string,
    params: AdminSubscriptionListParams = {}
  ): Promise<PaginatedAdminSubscriptionsResponse> {
    return apiClient.get<PaginatedAdminSubscriptionsResponse>(
      withQuery("/api/v1/admin/subscriptions", {
        search: params.search,
        status: params.status,
        meal_type: params.meal_type,
        meal_plan_id: params.meal_plan_id,
        from_date: params.from_date,
        to_date: params.to_date,
        skip: params.skip,
        limit: params.limit,
      }),
      {
        token,
        authScope: "admin",
      }
    );
  },

  getSubscriptionDetail(
    token: string,
    subscriptionId: number
  ): Promise<AdminSubscriptionDetailResponse> {
    return apiClient.get<AdminSubscriptionDetailResponse>(
      `/api/v1/admin/subscriptions/${subscriptionId}`,
      {
        token,
        authScope: "admin",
      }
    );
  },

  updateSubscriptionStatus(
    token: string,
    subscriptionId: number,
    payload: AdminSubscriptionStatusUpdateRequest
  ): Promise<Subscription> {
    return apiClient.patch<Subscription>(
      `/api/v1/admin/subscriptions/${subscriptionId}/status`,
      payload,
      {
        token,
        authScope: "admin",
      }
    );
  },

  listAuditLogs(
    token: string,
    params: { skip?: number; limit?: number } = {}
  ): Promise<AdminAuditLog[]> {
    return apiClient.get<AdminAuditLog[]>(
      withQuery("/api/v1/admin/audit/logs", {
        skip: params.skip,
        limit: params.limit,
      }),
      {
        token,
        authScope: "admin",
      }
    );
  },
};
