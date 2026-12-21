from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field

from app.schemas.absence import MealAbsenceResponse
from app.schemas.subscription import MealScheduleResponse
from app.schemas.wallet import WalletTransactionResponse


class CollectionTokenCreateRequest(BaseModel):
    meal_schedule_id: int = Field(..., gt=0)


class CollectionTokenResponse(BaseModel):
    meal_schedule_id: int
    qr_token: str
    expires_at: datetime


class CollectionVerifyRequest(BaseModel):
    qr_token: str = Field(..., min_length=16, max_length=256)


class CollectionVerifyResponse(BaseModel):
    meal_schedule_id: int
    student_id: int
    meal_id: int
    vendor_id: int
    status: str
    collected_at: datetime


class NutritionSummary(BaseModel):
    total_calories: int | None
    total_protein_grams: Decimal | None
    meals_with_nutrition_data: int
    meals_missing_nutrition_data: int


class FoodWasteIndicators(BaseModel):
    cancelled_in_advance_count: int
    missed_count: int
    estimated_meals_saved_via_absence: int


class StudentFoodTrackerResponse(BaseModel):
    upcoming_meals: list[MealScheduleResponse]
    collected_meals: list[MealScheduleResponse]
    missed_meals: list[MealScheduleResponse]
    cancelled_meals: list[MealScheduleResponse]
    absence_history: list[MealAbsenceResponse]
    wallet_balance: Decimal
    wallet_transactions: list[WalletTransactionResponse]
    weekly_collected_count: int
    monthly_collected_count: int
    total_meal_expenditure: Decimal
    nutrition_summary: NutritionSummary
    food_waste_indicators: FoodWasteIndicators
