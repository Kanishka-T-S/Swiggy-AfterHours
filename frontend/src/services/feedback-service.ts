import { apiClient } from "@/lib/api-client";
import type { MealFeedback, MealFeedbackCreateRequest } from "@/types/api";

export const feedbackService = {
  submitFeedback(
    payload: MealFeedbackCreateRequest,
    token?: string
  ): Promise<MealFeedback> {
    return apiClient.post<MealFeedback>("/api/v1/feedback", payload, {
      token,
    });
  },

  listMyFeedback(token?: string, limit = 50): Promise<MealFeedback[]> {
    return apiClient.get<MealFeedback[]>(
      `/api/v1/feedback/me?limit=${limit}`,
      { token }
    );
  },
};
