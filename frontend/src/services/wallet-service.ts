import { apiClient } from "@/lib/api-client";
import type {
  Wallet,
  WalletRedeemMealRequest,
  WalletTransaction,
} from "@/types/api";

export const walletService = {
  getMyWallet(token?: string): Promise<Wallet> {
    return apiClient.get<Wallet>("/api/v1/wallet/me", { token });
  },

  listMyTransactions(
    token?: string,
    limit = 20,
    skip = 0
  ): Promise<WalletTransaction[]> {
    return apiClient.get<WalletTransaction[]>(
      `/api/v1/wallet/me/transactions?skip=${skip}&limit=${limit}`,
      { token }
    );
  },

  redeemMeal(
    payload: WalletRedeemMealRequest,
    token?: string
  ): Promise<WalletTransaction> {
    return apiClient.post<WalletTransaction>("/api/v1/wallet/me/redeem", payload, {
      token,
    });
  },
};
