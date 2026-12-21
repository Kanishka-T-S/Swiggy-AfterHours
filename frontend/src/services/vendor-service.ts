import { apiClient } from "@/lib/api-client";
import type {
  Meal,
  MealCreateRequest,
  MealUpdateRequest,
  Vendor,
  VendorDashboardSummaryResponse,
  VendorLoginRequest,
  VendorTokenResponse,
  VendorUpdateRequest,
} from "@/types/api";

export const vendorService = {
  loginVendor(payload: VendorLoginRequest): Promise<VendorTokenResponse> {
    return apiClient.post<VendorTokenResponse>(
      "/api/v1/vendors/login",
      payload,
      { skipAuth: true }
    );
  },

  getMyProfile(token: string): Promise<Vendor> {
    return apiClient.get<Vendor>("/api/v1/vendors/me", {
      token,
      authScope: "vendor",
    });
  },

  updateMyProfile(
    payload: VendorUpdateRequest,
    token: string
  ): Promise<Vendor> {
    return apiClient.patch<Vendor>("/api/v1/vendors/me", payload, {
      token,
      authScope: "vendor",
    });
  },

  getDashboardSummary(
    token: string
  ): Promise<VendorDashboardSummaryResponse> {
    return apiClient.get<VendorDashboardSummaryResponse>(
      "/api/v1/vendor-dashboard/summary",
      { token, authScope: "vendor" }
    );
  },

  listMyMeals(vendorId: number, limit = 100): Promise<Meal[]> {
    return apiClient.get<Meal[]>(
      `/api/v1/meals?vendor_id=${vendorId}&limit=${limit}`,
      { skipAuth: true }
    );
  },

  createMeal(payload: MealCreateRequest, token: string): Promise<Meal> {
    return apiClient.post<Meal>("/api/v1/meals", payload, {
      token,
      authScope: "vendor",
    });
  },

  updateMeal(
    mealId: number,
    payload: MealUpdateRequest,
    token: string
  ): Promise<Meal> {
    return apiClient.patch<Meal>(`/api/v1/meals/${mealId}`, payload, {
      token,
      authScope: "vendor",
    });
  },
};
