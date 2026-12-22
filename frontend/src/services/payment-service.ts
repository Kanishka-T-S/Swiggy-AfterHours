import { apiClient } from "@/lib/api-client";
import type {
  DemoPaymentFailRequest,
  PaymentInitiateRequest,
  PaymentRecordStatus,
  StudentPaymentHistoryResponse,
  SubscriptionPayment,
} from "@/types/api";

export const paymentService = {
  listMyPayments(
    params?: {
      payment_status?: PaymentRecordStatus;
      skip?: number;
      limit?: number;
    },
    token?: string
  ): Promise<StudentPaymentHistoryResponse> {
    const search = new URLSearchParams();
    if (params?.payment_status) {
      search.set("payment_status", params.payment_status);
    }
    if (params?.skip !== undefined) {
      search.set("skip", String(params.skip));
    }
    search.set("limit", String(params?.limit ?? 20));
    const qs = search.toString();
    return apiClient.get<StudentPaymentHistoryResponse>(
      `/api/v1/payments/me${qs ? `?${qs}` : ""}`,
      { token }
    );
  },

  initiatePayment(
    payload: PaymentInitiateRequest,
    token?: string
  ): Promise<SubscriptionPayment> {
    return apiClient.post<SubscriptionPayment>(
      "/api/v1/payments/initiate",
      payload,
      { token }
    );
  },

  completeDemoPayment(
    paymentId: number,
    token?: string
  ): Promise<SubscriptionPayment> {
    return apiClient.post<SubscriptionPayment>(
      `/api/v1/payments/${paymentId}/demo-complete`,
      undefined,
      { token }
    );
  },

  failDemoPayment(
    paymentId: number,
    payload?: DemoPaymentFailRequest,
    token?: string
  ): Promise<SubscriptionPayment> {
    return apiClient.post<SubscriptionPayment>(
      `/api/v1/payments/${paymentId}/demo-fail`,
      payload,
      { token }
    );
  },
};
