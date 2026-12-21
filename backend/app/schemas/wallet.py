from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class WalletResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    student_id: int
    balance: Decimal
    updated_at: datetime


class WalletTransactionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    wallet_id: int
    student_id: int
    transaction_type: str
    direction: str
    amount: Decimal
    balance_after: Decimal
    reference_type: str | None
    reference_id: int | None
    idempotency_key: str
    description: str | None
    created_at: datetime


class WalletRedeemMealRequest(BaseModel):
    meal_id: int = Field(..., gt=0)
    idempotency_key: str | None = Field(default=None, min_length=4, max_length=100)


class AdminWalletAdjustmentRequest(BaseModel):
    student_id: int = Field(..., gt=0)
    direction: Literal["credit", "debit"]
    amount: Decimal = Field(..., gt=0, max_digits=10, decimal_places=2)
    description: str = Field(..., min_length=3, max_length=300)
    idempotency_key: str = Field(..., min_length=4, max_length=100)
