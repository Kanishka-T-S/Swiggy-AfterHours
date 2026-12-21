/**
 * Notification Service Interface (Phase 2H-B)
 *
 * Backend Audit Finding:
 * The Phase 1 FastAPI backend does not currently expose a notification model
 * or `/api/v1/notifications` endpoints. This module prepares the typed service
 * contract without fabricating notification records.
 */

export interface StudentNotification {
  id: number;
  category:
    | "subscription"
    | "schedule"
    | "absence_credit"
    | "qr_collection"
    | "menu_poll";
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export const notificationService = {
  isBackendSupported: false as const,

  async listMyNotifications(): Promise<StudentNotification[]> {
    return [];
  },

  async getUnreadCount(): Promise<number> {
    return 0;
  },
};
