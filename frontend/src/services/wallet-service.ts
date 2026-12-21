import { apiClient } from "@/lib/api-client";
import type { Wallet, WalletTransaction } from "@/types/api";

export const walletService = {
  getMyWallet(token?: string): Promise<Wallet> {
    return apiClient.get<Wallet>("/api/v1/wallet/me", { token });
  },

  listMyTransactions(token?: string, limit = 50): Promise<WalletTransaction[]> {
    return apiClient.get<WalletTransaction[]>(
      `/api/v1/wallet/me/transactions?limit=${limit}`,
      { token }
    );
  },
};
