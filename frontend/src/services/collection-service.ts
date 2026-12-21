import { apiClient } from "@/lib/api-client";
import type {
  CollectionTokenCreateRequest,
  CollectionTokenResponse,
  CollectionVerifyRequest,
  CollectionVerifyResponse,
  StudentFoodTrackerResponse,
} from "@/types/api";

export const collectionService = {
  generateToken(
    payload: CollectionTokenCreateRequest,
    token?: string
  ): Promise<CollectionTokenResponse> {
    return apiClient.post<CollectionTokenResponse>(
      "/api/v1/collections/tokens",
      payload,
      { token }
    );
  },

  verifyToken(
    payload: CollectionVerifyRequest,
    token?: string
  ): Promise<CollectionVerifyResponse> {
    return apiClient.post<CollectionVerifyResponse>(
      "/api/v1/collections/verify",
      payload,
      { token }
    );
  },

  getMyTracker(token?: string): Promise<StudentFoodTrackerResponse> {
    return apiClient.get<StudentFoodTrackerResponse>("/api/v1/tracker/me", {
      token,
    });
  },
};
