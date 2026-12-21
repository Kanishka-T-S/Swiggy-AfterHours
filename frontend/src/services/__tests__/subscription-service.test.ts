import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiClient } from "@/lib/api-client";
import { subscriptionService } from "@/services/subscription-service";
import type { Subscription, SubscriptionRenewRequest } from "@/types/api";

const baseSubscription: Subscription = {
  id: 15,
  student_id: 3,
  vendor_id: 5,
  meal_plan_id: 10,
  renewed_from_subscription_id: null,
  selected_meal_types: ["lunch", "dinner"],
  selected_weekdays: [0, 1, 2, 3, 4],
  preferred_food_format: "ready_to_eat",
  start_date: "2026-12-21",
  end_date: "2026-12-27",
  total_price: "700.00",
  status: "active",
  payment_status: "paid",
  paused_at: null,
  cancelled_at: null,
  expired_at: null,
  created_at: "2026-12-21T00:00:00Z",
  updated_at: "2026-12-21T00:00:00Z",
};

describe("subscriptionService lifecycle methods", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("calls POST /api/v1/subscriptions/{id}/pause and returns Subscription", async () => {
    const pausedSub: Subscription = {
      ...baseSubscription,
      status: "paused",
      paused_at: "2026-12-21T10:00:00Z",
    };
    const postSpy = vi.spyOn(apiClient, "post").mockResolvedValue(pausedSub);

    const result = await subscriptionService.pauseSubscription(15, "stu-jwt");

    expect(postSpy).toHaveBeenCalledWith(
      "/api/v1/subscriptions/15/pause",
      undefined,
      { token: "stu-jwt" }
    );
    expect(result).toEqual(pausedSub);
  });

  it("calls POST /api/v1/subscriptions/{id}/resume and returns Subscription", async () => {
    const postSpy = vi
      .spyOn(apiClient, "post")
      .mockResolvedValue(baseSubscription);

    const result = await subscriptionService.resumeSubscription(15, "stu-jwt");

    expect(postSpy).toHaveBeenCalledWith(
      "/api/v1/subscriptions/15/resume",
      undefined,
      { token: "stu-jwt" }
    );
    expect(result).toEqual(baseSubscription);
  });

  it("calls POST /api/v1/subscriptions/{id}/cancel and returns Subscription", async () => {
    const cancelledSub: Subscription = {
      ...baseSubscription,
      status: "cancelled",
      cancelled_at: "2026-12-21T11:00:00Z",
    };
    const postSpy = vi.spyOn(apiClient, "post").mockResolvedValue(cancelledSub);

    const result = await subscriptionService.cancelSubscription(15, "stu-jwt");

    expect(postSpy).toHaveBeenCalledWith(
      "/api/v1/subscriptions/15/cancel",
      undefined,
      { token: "stu-jwt" }
    );
    expect(result).toEqual(cancelledSub);
  });

  it("calls POST /api/v1/subscriptions/{id}/renew with SubscriptionRenewRequest and returns new Subscription", async () => {
    const renewPayload: SubscriptionRenewRequest = {
      start_date: "2026-12-28",
      selected_meal_types: ["lunch"],
      selected_weekdays: [0, 2, 4],
      preferred_food_format: "ready_to_cook",
    };
    const renewedSub: Subscription = {
      ...baseSubscription,
      id: 16,
      renewed_from_subscription_id: 15,
      selected_meal_types: ["lunch"],
      selected_weekdays: [0, 2, 4],
      preferred_food_format: "ready_to_cook",
      start_date: "2026-12-28",
      end_date: "2027-01-03",
      total_price: "350.00",
    };
    const postSpy = vi.spyOn(apiClient, "post").mockResolvedValue(renewedSub);

    const result = await subscriptionService.renewSubscription(
      15,
      renewPayload,
      "stu-jwt"
    );

    expect(postSpy).toHaveBeenCalledWith(
      "/api/v1/subscriptions/15/renew",
      renewPayload,
      { token: "stu-jwt" }
    );
    expect(result).toEqual(renewedSub);
  });

  it("propagates backend ApiError without swallowing it", async () => {
    const err = new ApiError(
      409,
      "Cannot resume subscription #15: overlaps with active subscription #14."
    );
    vi.spyOn(apiClient, "post").mockRejectedValueOnce(err);

    await expect(
      subscriptionService.resumeSubscription(15, "stu-jwt")
    ).rejects.toThrow(err);
  });
});
