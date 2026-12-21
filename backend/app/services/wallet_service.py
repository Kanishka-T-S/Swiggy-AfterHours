import uuid
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.meal import Meal
from app.models.student import Student
from app.models.wallet import StudentWallet, WalletTransaction


def get_or_create_wallet(
    db: Session, student_id: int, lock_for_update: bool = False
) -> StudentWallet:
    stmt = select(StudentWallet).where(StudentWallet.student_id == student_id)
    if lock_for_update:
        stmt = stmt.with_for_update()
    wallet = db.scalar(stmt)
    if wallet is None:
        wallet = StudentWallet(student_id=student_id, balance=Decimal("0.00"))
        db.add(wallet)
        db.flush()
        if lock_for_update:
            wallet = db.scalar(
                select(StudentWallet)
                .where(StudentWallet.id == wallet.id)
                .with_for_update()
            )
    return wallet


def record_wallet_transaction(
    db: Session,
    *,
    student_id: int,
    transaction_type: str,
    direction: str,
    amount: Decimal,
    idempotency_key: str,
    reference_type: str | None = None,
    reference_id: int | None = None,
    description: str | None = None,
) -> WalletTransaction:
    if amount <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Transaction amount must be positive.",
        )

    existing_tx = db.scalar(
        select(WalletTransaction).where(
            WalletTransaction.idempotency_key == idempotency_key
        )
    )
    if existing_tx is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate wallet transaction (idempotency key already used).",
        )

    wallet = get_or_create_wallet(db, student_id, lock_for_update=True)
    current_balance = Decimal(wallet.balance)

    if direction == "credit":
        new_balance = current_balance + amount
    elif direction == "debit":
        if current_balance < amount:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Insufficient wallet balance for this debit.",
            )
        new_balance = current_balance - amount
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid transaction direction.",
        )

    wallet.balance = new_balance
    tx = WalletTransaction(
        wallet_id=wallet.id,
        student_id=student_id,
        transaction_type=transaction_type,
        direction=direction,
        amount=amount,
        balance_after=new_balance,
        reference_type=reference_type,
        reference_id=reference_id,
        idempotency_key=idempotency_key,
        description=description,
    )
    db.add(wallet)
    db.add(tx)
    db.flush()
    return tx


def list_wallet_transactions(
    db: Session, student_id: int, skip: int = 0, limit: int = 50
) -> list[WalletTransaction]:
    stmt = (
        select(WalletTransaction)
        .where(WalletTransaction.student_id == student_id)
        .order_by(WalletTransaction.created_at.desc(), WalletTransaction.id.desc())
        .offset(skip)
        .limit(limit)
    )
    return list(db.scalars(stmt).all())


def redeem_meal_from_wallet(
    db: Session,
    student: Student,
    meal_id: int,
    idempotency_key: str | None = None,
) -> WalletTransaction:
    meal = db.get(Meal, meal_id)
    if meal is None or not meal.is_available:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Available meal not found.",
        )

    key = idempotency_key or f"redeem:{student.id}:{meal.id}:{uuid.uuid4().hex}"
    tx = record_wallet_transaction(
        db,
        student_id=student.id,
        transaction_type="meal_redemption",
        direction="debit",
        amount=Decimal(meal.price),
        idempotency_key=key,
        reference_type="meal",
        reference_id=meal.id,
        description=f"Redeemed meal '{meal.name}' using campus wallet credits",
    )
    db.commit()
    db.refresh(tx)
    return tx
