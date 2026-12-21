import { apiClient } from "@/lib/api-client";
import type { Meal, Vendor } from "@/types/api";

export const mealService = {
  listMeals(params?: {
    vendor_id?: number;
    meal_type?: string;
    food_format?: string;
    is_available?: boolean;
    limit?: number;
  }): Promise<Meal[]> {
    const search = new URLSearchParams();
    if (params?.vendor_id !== undefined) {
      search.set("vendor_id", String(params.vendor_id));
    }
    if (params?.meal_type) search.set("meal_type", params.meal_type);
    if (params?.food_format) search.set("food_format", params.food_format);
    if (params?.is_available !== undefined) {
      search.set("is_available", String(params.is_available));
    }
    search.set("limit", String(params?.limit ?? 100));
    const qs = search.toString();
    return apiClient.get<Meal[]>(`/api/v1/meals${qs ? `?${qs}` : ""}`, {
      skipAuth: true,
    });
  },

  listVendors(params?: { is_active?: boolean; limit?: number }): Promise<Vendor[]> {
    const search = new URLSearchParams();
    if (params?.is_active !== undefined) {
      search.set("is_active", String(params.is_active));
    }
    search.set("limit", String(params?.limit ?? 100));
    const qs = search.toString();
    return apiClient.get<Vendor[]>(`/api/v1/vendors${qs ? `?${qs}` : ""}`, {
      skipAuth: true,
    });
  },
};
