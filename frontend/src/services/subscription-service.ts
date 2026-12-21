import { apiClient } from "@/lib/api-client";
import type {
  MealPlan,
  MealSchedule,
  ScheduleGenerationResponse,
  Subscription,
  SubscriptionCreateRequest,
  SubscriptionRenewRequest,
} from "@/types/api";

export const subscriptionService = {
  listMealPlans(params?: {
    is_active?: boolean;
    duration_type?: string;
    limit?: number;
  }): Promise<MealPlan[]> {
    const search = new URLSearchParams();
    if (params?.is_active !== undefined) {
      search.set("is_active", String(params.is_active));
    }
    if (params?.duration_type) {
      search.set("duration_type", params.duration_type);
    }
    search.set("limit", String(params?.limit ?? 50));
    const qs = search.toString();
    return apiClient.get<MealPlan[]>(
      `/api/v1/meal-plans${qs ? `?${qs}` : ""}`,
      { skipAuth: true }
    );
  },

  getMealPlan(planId: number): Promise<MealPlan> {
    return apiClient.get<MealPlan>(`/api/v1/meal-plans/${planId}`, {
      skipAuth: true,
    });
  },

  listMySubscriptions(token?: string, limit?: number): Promise<Subscription[]> {
    const qs = limit !== undefined ? `?limit=${limit}` : "";
    return apiClient.get<Subscription[]>(`/api/v1/subscriptions${qs}`, {
      token,
    });
  },

  createSubscription(
    payload: SubscriptionCreateRequest,
    token?: string
  ): Promise<Subscription> {
    return apiClient.post<Subscription>("/api/v1/subscriptions", payload, {
      token,
    });
  },

  generateSchedules(
    subscriptionId: number,
    token?: string
  ): Promise<ScheduleGenerationResponse> {
    return apiClient.post<ScheduleGenerationResponse>(
      `/api/v1/subscriptions/${subscriptionId}/generate-schedules`,
      undefined,
      { token }
    );
  },

  pauseSubscription(
    subscriptionId: number,
    token?: string
  ): Promise<Subscription> {
    return apiClient.post<Subscription>(
      `/api/v1/subscriptions/${subscriptionId}/pause`,
      undefined,
      { token }
    );
  },

  resumeSubscription(
    subscriptionId: number,
    token?: string
  ): Promise<Subscription> {
    return apiClient.post<Subscription>(
      `/api/v1/subscriptions/${subscriptionId}/resume`,
      undefined,
      { token }
    );
  },

  cancelSubscription(
    subscriptionId: number,
    token?: string
  ): Promise<Subscription> {
    return apiClient.post<Subscription>(
      `/api/v1/subscriptions/${subscriptionId}/cancel`,
      undefined,
      { token }
    );
  },

  renewSubscription(
    subscriptionId: number,
    payload?: SubscriptionRenewRequest,
    token?: string
  ): Promise<Subscription> {
    return apiClient.post<Subscription>(
      `/api/v1/subscriptions/${subscriptionId}/renew`,
      payload,
      { token }
    );
  },

  listMySchedules(
    params?: {
      status?: string;
      from_date?: string;
      to_date?: string;
      subscription_id?: number;
      sort_order?: "asc" | "desc";
      skip?: number;
      limit?: number;
    },
    token?: string
  ): Promise<MealSchedule[]> {
    const search = new URLSearchParams();
    if (params?.status) search.set("status", params.status);
    if (params?.from_date) search.set("from_date", params.from_date);
    if (params?.to_date) search.set("to_date", params.to_date);
    if (params?.subscription_id !== undefined) {
      search.set("subscription_id", String(params.subscription_id));
    }
    if (params?.sort_order) search.set("sort_order", params.sort_order);
    if (params?.skip !== undefined) search.set("skip", String(params.skip));
    search.set("limit", String(params?.limit ?? 100));
    const qs = search.toString();
    return apiClient.get<MealSchedule[]>(
      `/api/v1/schedules/me${qs ? `?${qs}` : ""}`,
      { token }
    );
  },

  async listAllMySchedulesForRange(
    params: {
      from_date: string;
      to_date: string;
      subscription_id?: number;
      status?: string;
      sort_order?: "asc" | "desc";
    },
    token?: string,
    options?: { isCancelled?: () => boolean }
  ): Promise<MealSchedule[]> {
    const PAGE_LIMIT = 200;
    const byId = new Map<number, MealSchedule>();
    let skip = 0;

    while (true) {
      if (options?.isCancelled?.()) {
        return Array.from(byId.values());
      }
      const page = await subscriptionService.listMySchedules(
        {
          from_date: params.from_date,
          to_date: params.to_date,
          subscription_id: params.subscription_id,
          status: params.status,
          sort_order: params.sort_order ?? "asc",
          skip,
          limit: PAGE_LIMIT,
        },
        token
      );
      for (const item of page) {
        byId.set(item.id, item);
      }
      if (page.length < PAGE_LIMIT) {
        break;
      }
      skip += PAGE_LIMIT;
    }

    return Array.from(byId.values());
  },
};
