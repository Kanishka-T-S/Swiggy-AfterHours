from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

DemoPaymentMethodLiteral = Literal["demo_upi", "demo_card"]
PaymentStatusLiteral = Literal["pending", "succeeded", "failed", "refunded"]


class PaymentInitiateRequest(BaseModel):
    subscription_id: int = Field(..., ge=1)
    payment_method: DemoPaymentMethodLiteral = "demo_upi"


class DemoPaymentFailRequest(BaseModel):
    failure_reason: str | None = Field(default=None, max_length=300)


class SubscriptionPaymentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    subscription_id: int
    student_id: int
    meal_plan_id: int | None = None
    meal_plan_name: str | None = None
    subscription_status: str | None = None
    amount: Decimal
    currency: str
    payment_method: str
    payment_mode: str
    payment_status: PaymentStatusLiteral
    payment_reference: str
    failure_reason: str | None = None
    paid_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class StudentPaymentHistoryResponse(BaseModel):
    items: list[SubscriptionPaymentResponse]
    total: int
    total_succeeded_count: int
    total_pending_count: int
    total_failed_count: int
    total_refunded_count: int
    skip: int
    limit: int
