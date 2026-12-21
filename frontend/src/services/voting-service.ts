import { apiClient } from "@/lib/api-client";
import type {
  MealSuggestion,
  MealSuggestionCreateRequest,
  MenuPoll,
  MenuVoteRequest,
  MenuVoteResponse,
  PollResultsResponse,
} from "@/types/api";

export const votingService = {
  listPolls(isActive?: boolean): Promise<MenuPoll[]> {
    const qs =
      isActive !== undefined ? `?is_active=${String(isActive)}` : "";
    return apiClient.get<MenuPoll[]>(`/api/v1/polls${qs}`, {
      skipAuth: true,
    });
  },

  voteInPoll(
    pollId: number,
    payload: MenuVoteRequest,
    token?: string
  ): Promise<MenuVoteResponse> {
    return apiClient.post<MenuVoteResponse>(
      `/api/v1/polls/${pollId}/vote`,
      payload,
      { token }
    );
  },

  getPollResults(pollId: number): Promise<PollResultsResponse> {
    return apiClient.get<PollResultsResponse>(
      `/api/v1/polls/${pollId}/results`,
      { skipAuth: true }
    );
  },

  createSuggestion(
    payload: MealSuggestionCreateRequest,
    token?: string
  ): Promise<MealSuggestion> {
    return apiClient.post<MealSuggestion>("/api/v1/polls/suggestions", payload, {
      token,
    });
  },

  listSuggestions(limit = 50): Promise<MealSuggestion[]> {
    return apiClient.get<MealSuggestion[]>(
      `/api/v1/polls/suggestions?limit=${limit}`,
      { skipAuth: true }
    );
  },
};
