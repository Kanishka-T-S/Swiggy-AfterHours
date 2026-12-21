import { apiClient } from "@/lib/api-client";
import type {
  CollectionVerifyResponse,
  Meal,
  MealCreateRequest,
  MealUpdateRequest,
  Vendor,
  VendorBusinessAnalyticsResponse,
  VendorCustomerSegment,
  VendorDashboardSummaryResponse,
  VendorLoginRequest,
  VendorMealDemandItem,
  VendorOrderItem,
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
    token: string,
    params?: { from_date?: string; to_date?: string }
  ): Promise<VendorDashboardSummaryResponse> {
    const search = new URLSearchParams();
    if (params?.from_date) search.set("from_date", params.from_date);
    if (params?.to_date) search.set("to_date", params.to_date);
    const qs = search.toString();
    return apiClient.get<VendorDashboardSummaryResponse>(
      `/api/v1/vendor-dashboard/summary${qs ? `?${qs}` : ""}`,
      { token, authScope: "vendor" }
    );
  },

  getBusinessAnalytics(
    token: string,
    params?: {
      from_date?: string;
      to_date?: string;
      customer_segment?: VendorCustomerSegment;
      customer_skip?: number;
      customer_limit?: number;
    }
  ): Promise<VendorBusinessAnalyticsResponse> {
    const search = new URLSearchParams();
    if (params?.from_date) search.set("from_date", params.from_date);
    if (params?.to_date) search.set("to_date", params.to_date);
    if (params?.customer_segment && params.customer_segment !== "all") {
      search.set("customer_segment", params.customer_segment);
    }
    if (params?.customer_skip !== undefined) {
      search.set("customer_skip", String(params.customer_skip));
    }
    if (params?.customer_limit !== undefined) {
      search.set("customer_limit", String(params.customer_limit));
    }
    const qs = search.toString();
    return apiClient.get<VendorBusinessAnalyticsResponse>(
      `/api/v1/vendor-dashboard/analytics${qs ? `?${qs}` : ""}`,
      { token, authScope: "vendor" }
    );
  },

  getOrders(
    token: string,
    params?: {
      status?: string;
      meal_type?: string;
      from_date?: string;
      to_date?: string;
      search?: string;
      skip?: number;
      limit?: number;
    }
  ): Promise<VendorOrderItem[]> {
    const search = new URLSearchParams();
    if (params?.status) search.set("status", params.status);
    if (params?.meal_type) search.set("meal_type", params.meal_type);
    if (params?.from_date) search.set("from_date", params.from_date);
    if (params?.to_date) search.set("to_date", params.to_date);
    if (params?.search) search.set("search", params.search);
    if (params?.skip !== undefined) search.set("skip", String(params.skip));
    search.set("limit", String(params?.limit ?? 20));
    const qs = search.toString();
    return apiClient.get<VendorOrderItem[]>(
      `/api/v1/vendor-dashboard/orders${qs ? `?${qs}` : ""}`,
      { token, authScope: "vendor" }
    );
  },

  getDemand(
    token: string,
    params?: {
      from_date?: string;
      to_date?: string;
      meal_type?: string;
      status?: string;
      search?: string;
      skip?: number;
      limit?: number;
    }
  ): Promise<VendorMealDemandItem[]> {
    const search = new URLSearchParams();
    if (params?.from_date) search.set("from_date", params.from_date);
    if (params?.to_date) search.set("to_date", params.to_date);
    if (params?.meal_type) search.set("meal_type", params.meal_type);
    if (params?.status) search.set("status", params.status);
    if (params?.search) search.set("search", params.search);
    if (params?.skip !== undefined) search.set("skip", String(params.skip));
    search.set("limit", String(params?.limit ?? 20));
    const qs = search.toString();
    return apiClient.get<VendorMealDemandItem[]>(
      `/api/v1/vendor-dashboard/demand${qs ? `?${qs}` : ""}`,
      { token, authScope: "vendor" }
    );
  },

  verifyCollectionToken(
    qrToken: string,
    token: string
  ): Promise<CollectionVerifyResponse> {
    return apiClient.post<CollectionVerifyResponse>(
      "/api/v1/collections/verify",
      { qr_token: qrToken },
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
