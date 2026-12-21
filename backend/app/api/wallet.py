from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.deps import get_current_admin, get_current_student
from app.database import get_db
from app.models.admin_user import AdminUser
from app.models.student import Student
from app.schemas.wallet import (
    AdminWalletAdjustmentRequest,
    WalletRedeemMealRequest,
    WalletResponse,
    WalletTransactionResponse,
)
from app.services.wallet_service import (
    get_or_create_wallet,
    list_wallet_transactions,
    record_wallet_transaction,
    redeem_meal_from_wallet,
)

router = APIRouter(prefix="/wallet", tags=["Campus Food Wallet"])


@router.get("/me", response_model=WalletResponse)
def get_my_wallet(
    current_student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    wallet = get_or_create_wallet(db, current_student.id)
    db.commit()
    db.refresh(wallet)
    return wallet


@router.get("/me/transactions", response_model=list[WalletTransactionResponse])
def list_my_wallet_transactions(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    current_student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    return list_wallet_transactions(db, current_student.id, skip=skip, limit=limit)


@router.post(
    "/me/redeem",
    response_model=WalletTransactionResponse,
    status_code=status.HTTP_201_CREATED,
)
def redeem_meal_endpoint(
    payload: WalletRedeemMealRequest,
    current_student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    return redeem_meal_from_wallet(
        db,
        student=current_student,
        meal_id=payload.meal_id,
        idempotency_key=payload.idempotency_key,
    )


@router.post(
    "/admin/adjust",
    response_model=WalletTransactionResponse,
    status_code=status.HTTP_201_CREATED,
)
def admin_adjust_wallet_endpoint(
    payload: AdminWalletAdjustmentRequest,
    current_admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    student = db.get(Student, payload.student_id)
    if student is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Student not found.",
        )
    tx = record_wallet_transaction(
        db,
        student_id=student.id,
        transaction_type="admin_adjustment",
        direction=payload.direction,
        amount=payload.amount,
        idempotency_key=payload.idempotency_key,
        reference_type="admin_user",
        reference_id=current_admin.id,
        description=payload.description,
    )
    db.commit()
    db.refresh(tx)
    return tx
