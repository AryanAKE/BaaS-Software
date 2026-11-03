"""
BaaS — Subscription Plans & Simulated Payment Endpoints
GET  /subscriptions/plans           — List available subscription plans
GET  /subscriptions/my              — Current user's active subscription
POST /subscriptions/subscribe       — Subscribe to a plan (simulated payment)
POST /subscriptions/pay-per-swap    — Record a simulated pay-per-swap transaction
GET  /subscriptions/transactions    — Customer's transaction history
"""
import uuid
import random
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from pydantic import BaseModel

from app.core.database import get_db
from app.api.v1.deps import require_customer
from app.models.user import User
from app.models.finance import (
    SubscriptionPlan, UserSubscription, Transaction,
    BillingCycle, TransactionType, TransactionStatus,
)

router = APIRouter()


# ── Schemas ───────────────────────────────────────────────────────────────────

class PlanOut(BaseModel):
    id: int
    name: str
    description: str
    billing_cycle: BillingCycle
    price_inr: float
    swaps_included: int
    swap_discount_pct: float
    model_config = {"from_attributes": True}


class SubscriptionOut(BaseModel):
    id: int
    plan_id: int
    plan_name: str
    started_at: datetime
    expires_at: datetime | None
    is_active: bool
    swaps_used: int
    model_config = {"from_attributes": True}


class SubscribeRequest(BaseModel):
    plan_id: int


class PayPerSwapRequest(BaseModel):
    reservation_id: int
    amount_inr: float


class TransactionOut(BaseModel):
    id: int
    transaction_type: TransactionType
    status: TransactionStatus
    amount_inr: float
    description: str
    gateway_reference: str | None
    failure_reason: str | None
    created_at: datetime
    model_config = {"from_attributes": True}


# ── Helpers ───────────────────────────────────────────────────────────────────

def _simulate_payment(amount: float) -> tuple[TransactionStatus, str | None, str]:
    """
    Simulate a payment gateway call.
    95% success rate. Returns (status, failure_reason, gateway_ref).
    """
    gateway_ref = f"SIM-{uuid.uuid4().hex[:12].upper()}"
    if random.random() < 0.95:
        return TransactionStatus.SUCCESS, None, gateway_ref
    reasons = ["Insufficient funds", "Card declined", "Network timeout"]
    return TransactionStatus.FAILED, random.choice(reasons), gateway_ref


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("/plans", response_model=list[PlanOut])
def list_plans(db: Session = Depends(get_db), _: User = Depends(require_customer)):
    return db.query(SubscriptionPlan).filter(SubscriptionPlan.is_active == True).all()


@router.get("/my", response_model=SubscriptionOut | None)
def my_subscription(current_user: User = Depends(require_customer), db: Session = Depends(get_db)):
    sub = current_user.subscription
    if not sub or not sub.is_active:
        return None
    return SubscriptionOut(
        id=sub.id,
        plan_id=sub.plan_id,
        plan_name=sub.plan.name,
        started_at=sub.started_at,
        expires_at=sub.expires_at,
        is_active=sub.is_active,
        swaps_used=sub.swaps_used,
    )


@router.post("/subscribe", response_model=TransactionOut, status_code=status.HTTP_201_CREATED)
def subscribe_to_plan(
    body: SubscribeRequest,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    plan = db.get(SubscriptionPlan, body.plan_id)
    if not plan or not plan.is_active:
        raise HTTPException(status_code=404, detail="Plan not found or inactive")

    # Simulate payment
    pay_status, fail_reason, gateway_ref = _simulate_payment(plan.price_inr)

    txn = Transaction(
        user_id=current_user.id,
        transaction_type=TransactionType.SUBSCRIPTION,
        status=pay_status,
        amount_inr=plan.price_inr,
        description=f"Subscription: {plan.name}",
        gateway_reference=gateway_ref,
        failure_reason=fail_reason,
    )
    db.add(txn)

    if pay_status == TransactionStatus.SUCCESS:
        # Deactivate any existing subscription
        existing = current_user.subscription
        if existing:
            existing.is_active = False

        now = datetime.now(timezone.utc)
        if plan.billing_cycle == BillingCycle.MONTHLY:
            expires = now + timedelta(days=30)
        elif plan.billing_cycle == BillingCycle.ANNUAL:
            expires = now + timedelta(days=365)
        else:
            expires = None  # PAY_PER_SWAP — no fixed expiry

        sub = UserSubscription(
            user_id=current_user.id,
            plan_id=plan.id,
            started_at=now,
            expires_at=expires,
            is_active=True,
            swaps_used=0,
        )
        db.add(sub)

    db.commit()
    db.refresh(txn)
    return txn


@router.post("/pay-per-swap", response_model=TransactionOut, status_code=status.HTTP_201_CREATED)
def pay_per_swap(
    body: PayPerSwapRequest,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """Record a simulated pay-per-swap transaction."""
    pay_status, fail_reason, gateway_ref = _simulate_payment(body.amount_inr)

    txn = Transaction(
        user_id=current_user.id,
        transaction_type=TransactionType.SWAP,
        status=pay_status,
        amount_inr=body.amount_inr,
        description=f"Pay-per-swap for reservation #{body.reservation_id}",
        gateway_reference=gateway_ref,
        failure_reason=fail_reason,
    )
    db.add(txn)
    db.commit()
    db.refresh(txn)
    return txn


@router.get("/transactions", response_model=list[TransactionOut])
def list_transactions(
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    return (
        db.query(Transaction)
        .filter(Transaction.user_id == current_user.id)
        .order_by(Transaction.created_at.desc())
        .all()
    )
