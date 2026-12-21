import { apiClient } from "@/lib/api-client";
import type { AbsenceDeclareRequest, MealAbsence } from "@/types/api";

export const absenceService = {
  declareAbsence(
    payload: AbsenceDeclareRequest,
    token?: string
  ): Promise<MealAbsence> {
    return apiClient.post<MealAbsence>("/api/v1/absences", payload, { token });
  },

  listMyAbsences(
    params?: { skip?: number; limit?: number },
    token?: string
  ): Promise<MealAbsence[]> {
    const skip = params?.skip ?? 0;
    const limit = params?.limit ?? 20;
    return apiClient.get<MealAbsence[]>(
      `/api/v1/absences/me?skip=${skip}&limit=${limit}`,
      { token }
    );
  },
};
