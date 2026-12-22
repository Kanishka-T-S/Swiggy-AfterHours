export type MealType = "breakfast" | "lunch" | "dinner" | "snacks";
export type FoodFormat = "ready_to_eat" | "ready_to_cook";
export type DurationType = "daily" | "weekly" | "monthly" | "custom";
export type SubscriptionStatus =
  | "active"
  | "paused"
  | "cancelled"
  | "expired"
  | "pending_payment";
export type MealScheduleStatus = "scheduled" | "collected" | "cancelled" | "missed";
export type BatchStatus =
  | "planned"
  | "preparing"
  | "dispatched"
  | "arrived_at_pickup"
  | "completed";

export interface Student {
  id: number;
  registration_number: string;
  name: string;
  email: string;
  department: string;
  year_of_study: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface StudentRegisterRequest {
  registration_number: string;
  name: string;
  email: string;
  department: string;
  year_of_study: number;
  password: string;
}

export interface StudentLoginRequest {
  email: string;
  password: string;
}

export interface StudentProfileUpdate {
  name?: string;
  department?: string;
  year_of_study?: number;
}

export interface StudentTokenResponse {
  access_token: string;
  token_type: string;
  role: string;
  student: Student;
}

export interface Vendor {
  id: number;
  name: string;
  contact_person: string;
  email: string;
  phone: string;
  food_category: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface VendorLoginRequest {
  email: string;
  password: string;
}

export interface VendorUpdateRequest {
  contact_person?: string;
  phone?: string;
  food_category?: string;
}

export interface VendorTokenResponse {
  access_token: string;
  token_type: string;
  role: string;
  vendor: Vendor;
}

export interface MealCreateRequest {
  name: string;
  description?: string;
  meal_type: MealType;
  food_format: FoodFormat;
  price: string;
  calories?: number | null;
  protein_grams?: string | null;
  is_available?: boolean;
}

export interface MealUpdateRequest {
  name?: string;
  description?: string;
  meal_type?: MealType;
  food_format?: FoodFormat;
  price?: string;
  calories?: number | null;
  protein_grams?: string | null;
  is_available?: boolean;
}

export interface VendorDemandSlot {
  scheduled_date: string;
  meal_type: MealType;
  scheduled_quantity: number;
  collected_quantity: number;
  cancelled_quantity: number;
}

export interface VendorMealPerformanceItem {
  meal_id: number;
  meal_name: string;
  meal_type: MealType;
  is_available: boolean;
  scheduled_count: number;
  collected_count: number;
  cancelled_count: number;
  missed_count: number;
}

export interface VendorDashboardSummaryResponse {
  vendor_id: number;
  vendor_name: string;
  total_menu_items: number;
  available_menu_items: number;
  total_scheduled: number;
  total_collected: number;
  total_cancelled: number;
  total_missed: number;
  today_scheduled: number;
  today_collected: number;
  average_rating: number | null;
  feedback_count: number;
  rating_distribution: Record<string, number>;
  meal_performance: VendorMealPerformanceItem[];
  upcoming_demand: VendorDemandSlot[];
  recent_feedback: MealFeedback[];
}

export interface VendorOrderItem {
  schedule_id: number;
  meal_id: number;
  meal_name: string;
  meal_type: MealType;
  student_registration_number: string;
  scheduled_date: string;
  scheduled_datetime: string;
  status: MealScheduleStatus;
  collected_at: string | null;
  pickup_point_name: string | null;
  batch_code: string | null;
  batch_status: BatchStatus | null;
}

export interface VendorMealDemandItem {
  scheduled_date: string;
  meal_type: MealType;
  meal_id: number;
  meal_name: string;
  food_format: FoodFormat;
  scheduled_datetime: string;
  scheduled_count: number;
  collected_count: number;
  cancelled_count: number;
  missed_count: number;
  total_count: number;
  pending_preparation_count: number;
  daily_capacity: number | null;
  capacity_utilization_pct: number | null;
  pickup_point_name: string | null;
}

export interface Meal {
  id: number;
  vendor_id: number;
  name: string;
  description: string | null;
  meal_type: MealType;
  food_format: FoodFormat;
  price: string;
  calories: number | null;
  protein_grams: string | null;
  is_available: boolean;
  created_at: string;
  updated_at: string;
}

export interface MealPlan {
  id: number;
  vendor_id: number | null;
  name: string;
  description: string | null;
  duration_type: DurationType;
  duration_days: number;
  included_meal_types: MealType[];
  allowed_food_formats: FoodFormat[];
  available_weekdays: number[];
  daily_capacity: number | null;
  max_subscribers: number | null;
  price: string;
  absence_credit_percentage: string;
  cutoff_hours_before_meal: number;
  is_published: boolean;
  valid_from: string | null;
  valid_until: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MealPlanItem {
  id: number;
  meal_plan_id: number;
  meal_id: number;
  meal_type: MealType;
  day_of_week: number | null;
}

export interface SubscriptionCreateRequest {
  meal_plan_id: number;
  selected_meal_types: MealType[];
  selected_weekdays?: number[];
  preferred_food_format: FoodFormat;
  start_date: string;
  require_payment?: boolean;
}

export interface SubscriptionRenewRequest {
  start_date?: string;
  selected_meal_types?: MealType[];
  selected_weekdays?: number[];
  preferred_food_format?: FoodFormat;
  require_payment?: boolean;
}

export interface Subscription {
  id: number;
  student_id: number;
  vendor_id: number | null;
  meal_plan_id: number;
  renewed_from_subscription_id: number | null;
  selected_meal_types: MealType[];
  selected_weekdays: number[];
  preferred_food_format: FoodFormat;
  start_date: string;
  end_date: string;
  total_price: string;
  status: SubscriptionStatus;
  payment_status: string;
  paused_at: string | null;
  cancelled_at: string | null;
  expired_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MealSchedule {
  id: number;
  subscription_id: number;
  student_id: number;
  meal_id: number;
  vendor_id: number;
  scheduled_date: string;
  meal_type: MealType;
  scheduled_datetime: string;
  cutoff_datetime: string;
  unit_price: string;
  status: MealScheduleStatus;
  meal_name?: string | null;
  food_format?: FoodFormat | string | null;
  vendor_name?: string | null;
  meal_plan_id?: number | null;
  meal_plan_name?: string | null;
  subscription_status?: SubscriptionStatus | string | null;
  created_at: string;
  updated_at: string;
}

export interface ScheduleGenerationResponse {
  subscription_id: number;
  created_count: number;
  total_schedules: number;
}

export interface AbsenceDeclareRequest {
  meal_schedule_id: number;
  reason?: string;
}

export interface MealAbsence {
  id: number;
  student_id: number;
  meal_schedule_id: number;
  reason: string | null;
  declared_at: string;
  credit_percentage: string;
  credit_amount: string;
  status: "credited" | "rejected";
}

export interface Wallet {
  id: number;
  student_id: number;
  balance: string;
  updated_at: string;
}

export interface WalletTransaction {
  id: number;
  wallet_id: number;
  student_id: number;
  transaction_type:
    | "absence_credit"
    | "meal_redemption"
    | "subscription_debit"
    | "refund"
    | "admin_adjustment";
  direction: "credit" | "debit";
  amount: string;
  balance_after: string;
  reference_type: string | null;
  reference_id: number | null;
  idempotency_key: string;
  description: string | null;
  created_at: string;
}

export interface WalletRedeemMealRequest {
  meal_id: number;
  idempotency_key?: string;
}

export interface CollectionTokenCreateRequest {
  meal_schedule_id: number;
}

export interface CollectionTokenResponse {
  meal_schedule_id: number;
  qr_token: string;
  expires_at: string;
}

export interface CollectionVerifyRequest {
  qr_token: string;
}

export interface CollectionVerifyResponse {
  meal_schedule_id: number;
  student_id: number;
  meal_id: number;
  vendor_id: number;
  status: string;
  collected_at: string;
}

export interface NutritionSummary {
  total_calories: number | null;
  total_protein_grams: string | null;
  meals_with_nutrition_data: number;
  meals_missing_nutrition_data: number;
}

export interface FoodWasteIndicators {
  cancelled_in_advance_count: number;
  missed_count: number;
  estimated_meals_saved_via_absence: number;
}

export interface StudentFoodTrackerResponse {
  upcoming_meals: MealSchedule[];
  collected_meals: MealSchedule[];
  missed_meals: MealSchedule[];
  cancelled_meals: MealSchedule[];
  absence_history: MealAbsence[];
  wallet_balance: string;
  wallet_transactions: WalletTransaction[];
  weekly_collected_count: number;
  monthly_collected_count: number;
  total_meal_expenditure: string;
  nutrition_summary: NutritionSummary;
  food_waste_indicators: FoodWasteIndicators;
}

export interface MealFeedbackCreateRequest {
  meal_schedule_id: number;
  rating: number;
  comment?: string;
  quality_issue_reported?: boolean;
  issue_category?: string;
}

export interface MealFeedback {
  id: number;
  student_id: number;
  meal_schedule_id: number;
  meal_id: number;
  vendor_id: number;
  rating: number;
  comment: string | null;
  quality_issue_reported: boolean;
  issue_category: string | null;
  created_at: string;
}

export interface MenuOption {
  id: number;
  poll_id: number;
  meal_id: number | null;
  option_name: string;
  meal_type: MealType;
}

export interface MenuPoll {
  id: number;
  title: string;
  description: string | null;
  week_start_date: string;
  voting_deadline: string;
  is_active: boolean;
  created_at: string;
  options: MenuOption[];
}

export interface MenuVoteRequest {
  option_id: number;
}

export interface MenuVoteResponse {
  id: number;
  poll_id: number;
  option_id: number;
  student_id: number;
  created_at: string;
}

export interface PollOptionResult {
  option_id: number;
  option_name: string;
  meal_type: MealType;
  vote_count: number;
}

export interface PollResultsResponse {
  poll_id: number;
  title: string;
  total_votes: number;
  results: PollOptionResult[];
}

export interface MealSuggestionCreateRequest {
  dish_name: string;
  meal_type: MealType;
  description?: string;
}

export interface MealSuggestion {
  id: number;
  student_id: number;
  dish_name: string;
  meal_type: MealType;
  description: string | null;
  status: "pending" | "reviewed" | "approved" | "rejected";
  created_at: string;
}

export interface PickupPoint {
  id: number;
  name: string;
  location_description: string;
  campus_zone: string;
  is_active: boolean;
  created_at: string;
}

export interface DeliveryBatch {
  id: number;
  batch_code: string;
  vendor_id: number;
  pickup_point_id: number;
  delivery_date: string;
  meal_type: MealType;
  status: BatchStatus;
  simulated_partner_name: string | null;
  item_count: number;
  created_at: string;
  updated_at: string;
}


// ==========================================
// Phase 4A & 4B — Campus Admin Portal Types
// ==========================================

export interface AdminUser {
  id: number;
  name: string;
  email: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AdminLoginRequest {
  email: string;
  password: string;
}

export interface AdminTokenResponse {
  access_token: string;
  token_type: string;
  role: "admin";
  admin: AdminUser;
}

export interface AdminRecentSubscriptionItem {
  id: number;
  student_id: number;
  student_name: string;
  student_registration_number: string;
  meal_plan_name: string;
  status: SubscriptionStatus;
  start_date: string;
  end_date: string;
  total_price: string;
  created_at: string;
}

export interface AdminDashboardSummaryResponse {
  campus_date_ist: string;
  total_students: number;
  active_students: number;
  inactive_students: number;
  total_vendors: number;
  active_vendors: number;
  inactive_vendors: number;
  active_subscriptions: number;
  today_scheduled_meals: number;
  today_collected_meals: number;
  today_pending_collections: number;
  today_cancelled_meals: number;
  today_missed_meals: number;
  recent_subscriptions: AdminRecentSubscriptionItem[];
  recent_students: Student[];
  recent_vendors: Vendor[];
}

export interface AdminStudentListItem extends Student {
  active_subscription_count: number;
  active_plan_name: string | null;
}

export interface PaginatedAdminStudentsResponse {
  items: AdminStudentListItem[];
  total: number;
  skip: number;
  limit: number;
}

export interface AdminStudentDetailResponse {
  student: Student;
  subscriptions: Subscription[];
  recent_schedules: MealSchedule[];
  wallet_balance: string;
  recent_transactions: WalletTransaction[];
}

export interface AdminVendorListItem extends Vendor {
  total_meals: number;
  available_meals: number;
  scheduled_meals_count: number;
}

export interface PaginatedAdminVendorsResponse {
  items: AdminVendorListItem[];
  total: number;
  skip: number;
  limit: number;
}

export interface AdminVendorDetailResponse {
  vendor: Vendor;
  meals: Meal[];
  scheduled_count: number;
  collected_count: number;
  cancelled_count: number;
  missed_count: number;
  average_rating: number | null;
  feedback_count: number;
}

export interface AdminSubscriptionListItem {
  id: number;
  student_id: number;
  student_name: string;
  student_registration_number: string;
  meal_plan_id: number;
  meal_plan_name: string;
  selected_meal_types: MealType[];
  preferred_food_format: FoodFormat;
  start_date: string;
  end_date: string;
  total_price: string;
  status: SubscriptionStatus;
  created_at: string;
}

export interface PaginatedAdminSubscriptionsResponse {
  items: AdminSubscriptionListItem[];
  total: number;
  skip: number;
  limit: number;
}

export interface AdminSubscriptionDetailResponse {
  subscription: Subscription;
  student: Student;
  meal_plan_name: string;
  schedule_summary: Record<string, number>;
  recent_schedules: MealSchedule[];
}

export interface AdminSubscriptionStatusUpdateRequest {
  status: "active" | "paused" | "cancelled";
  reason?: string;
}

export interface AdminAuditLog {
  id: number;
  admin_id: number;
  action: string;
  target_type: string;
  target_id: number;
  details: string | null;
  created_at: string;
}

export type VendorCustomerSegment =
  | "all"
  | "active"
  | "expiring_3d"
  | "expiring_7d"
  | "paused"
  | "pending_payment";

export interface VendorSubscriptionTrendPoint {
  date: string;
  new_count: number;
  renewed_count: number;
  cancelled_count: number;
}

export interface VendorSubscriptionMetrics {
  active_subscribers: number;
  active_subscriptions: number;
  paused_subscriptions: number;
  cancelled_subscriptions: number;
  expired_subscriptions: number;
  pending_payment_subscriptions: number;
  total_subscriptions: number;
  expiring_in_3_days: number;
  expiring_in_7_days: number;
  new_subscriptions_in_period: number;
  renewed_subscriptions_in_period: number;
  cancelled_in_period: number;
  customers_who_renewed_count: number;
  renewal_share_pct: number | null;
  status_distribution: Record<string, number>;
  daily_trends: VendorSubscriptionTrendPoint[];
}

export interface VendorMealPlanPerformanceItem {
  plan_id: number;
  plan_name: string;
  duration_type: DurationType;
  is_published: boolean;
  is_active: boolean;
  daily_capacity: number | null;
  max_subscribers: number | null;
  active_subscribers: number;
  paused_subscribers: number;
  period_new_subscriptions: number;
  period_renewed_subscriptions: number;
  scheduled_meals: number;
  collected_meals: number;
}

export interface VendorMealPlanOverview {
  total_plans: number;
  published_plans: number;
  unpublished_or_inactive_plans: number;
  plans_with_zero_active_subscribers: number;
  plan_performance: VendorMealPlanPerformanceItem[];
}

export interface VendorCollectionMetrics {
  scheduled_in_period: number;
  collected_in_period: number;
  awaiting_collection: number;
  cancelled_in_period: number;
  missed_in_period: number;
  collection_completion_pct: number | null;
}

export interface VendorPaymentMetrics {
  has_payment_records: boolean;
  currency: string;
  gross_collected_amount: string;
  refunded_amount: string;
  succeeded_count: number;
  pending_count: number;
  failed_count: number;
  refunded_count: number;
  subscription_payment_status_counts: Record<string, number>;
  unavailable_reason: string | null;
}

export interface VendorCustomerInsightItem {
  student_id: number;
  student_name: string;
  registration_number: string;
  active_subscriptions_count: number;
  latest_subscription_id: number;
  current_plan_name: string;
  subscription_status: SubscriptionStatus;
  start_date: string;
  end_date: string;
  days_until_expiry: number | null;
  collected_count: number;
}

export interface VendorOperationalInsight {
  code: string;
  title: string;
  description: string;
  severity: string;
  metric_value: string;
  target_href: string;
}

export interface VendorBusinessAnalyticsResponse {
  vendor_id: number;
  vendor_name: string;
  from_date: string | null;
  to_date: string | null;
  subscription_metrics: VendorSubscriptionMetrics;
  meal_plan_metrics: VendorMealPlanOverview;
  collection_metrics: VendorCollectionMetrics;
  payment_metrics: VendorPaymentMetrics;
  customers: VendorCustomerInsightItem[];
  total_customers: number;
  operational_insights: VendorOperationalInsight[];
}

export type VendorCrmCustomerSegment =
  | "all"
  | "active"
  | "expiring_soon"
  | "paused"
  | "cancelled_or_expired"
  | "pending_payment";

export type VendorCrmSortBy = "urgency" | "recent" | "name" | "collections";

export interface VendorCustomerDirectoryItem {
  student_id: number;
  student_name: string;
  registration_number: string;
  department: string;
  year_of_study: number;
  is_student_active: boolean;
  total_subscriptions_count: number;
  active_subscriptions_count: number;
  latest_subscription_id: number;
  latest_meal_plan_id: number;
  current_plan_name: string;
  subscription_status: SubscriptionStatus;
  start_date: string;
  end_date: string;
  days_until_expiry: number | null;
  collected_count: number;
  scheduled_count: number;
  open_follow_up_notes_count: number;
  latest_note_at: string | null;
}

export interface VendorCustomerDirectoryResponse {
  items: VendorCustomerDirectoryItem[];
  total: number;
  skip: number;
  limit: number;
}

export type VendorCrmNoteType = "general" | "renewal_followup" | "issue";
export type VendorCrmFollowUpStatus = "none" | "open" | "resolved";

export interface VendorPermittedStudentProfile {
  id: number;
  registration_number: string;
  name: string;
  department: string;
  year_of_study: number;
  is_active: boolean;
}

export interface VendorCustomerSubscriptionItem {
  id: number;
  meal_plan_id: number;
  meal_plan_name: string;
  duration_type: DurationType;
  status: SubscriptionStatus;
  payment_status: string;
  start_date: string;
  end_date: string;
  total_price: string;
  selected_meal_types: MealType[];
  selected_weekdays: number[];
  preferred_food_format: FoodFormat;
  renewed_from_subscription_id: number | null;
  paused_at: string | null;
  cancelled_at: string | null;
  expired_at: string | null;
  created_at: string;
  is_renew_eligible: boolean;
  renewal_ineligible_reason: string | null;
}

export interface VendorCustomerNote {
  id: number;
  vendor_id: number;
  student_id: number;
  subscription_id: number | null;
  note_type: VendorCrmNoteType;
  follow_up_status: VendorCrmFollowUpStatus;
  note_text: string;
  created_at: string;
  updated_at: string;
}

export interface VendorCustomerNoteCreateRequest {
  subscription_id?: number | null;
  note_type: VendorCrmNoteType;
  follow_up_status: VendorCrmFollowUpStatus;
  note_text: string;
}

export interface VendorCustomerNoteUpdateRequest {
  note_type?: VendorCrmNoteType;
  follow_up_status?: VendorCrmFollowUpStatus;
  note_text?: string;
}

export interface VendorCustomerDetailResponse {
  student: VendorPermittedStudentProfile;
  subscriptions: VendorCustomerSubscriptionItem[];
  schedules: VendorOrderItem[];
  total_schedules: number;
  notes: VendorCustomerNote[];
}

export type DemoPaymentMethod = "demo_upi" | "demo_card";
export type PaymentRecordStatus = "pending" | "succeeded" | "failed" | "refunded";

export interface PaymentInitiateRequest {
  subscription_id: number;
  payment_method: DemoPaymentMethod;
}

export interface DemoPaymentFailRequest {
  failure_reason?: string;
}

export interface SubscriptionPayment {
  id: number;
  subscription_id: number;
  student_id: number;
  meal_plan_id: number | null;
  meal_plan_name: string | null;
  subscription_status: SubscriptionStatus | string | null;
  amount: string;
  currency: string;
  payment_method: string;
  payment_mode: string;
  payment_status: PaymentRecordStatus;
  payment_reference: string;
  failure_reason: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudentPaymentHistoryResponse {
  items: SubscriptionPayment[];
  total: number;
  total_succeeded_count: number;
  total_pending_count: number;
  total_failed_count: number;
  total_refunded_count: number;
  skip: number;
  limit: number;
}
