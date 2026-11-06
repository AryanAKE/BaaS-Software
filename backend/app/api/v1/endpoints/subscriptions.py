"""
BaaS — Subscription Plans & Simulated Payment Endpoints
GET  /subscriptions/plans        — List available subscription plans
GET  /subscriptions/my           — Current user's active subscription with remaining swaps
GET  /subscriptions/history      — Complete subscription history for customer
POST /subscriptions/subscribe    — Purchase subscription (simulated payment with failure support)
POST /subscriptions/pay-per-swap — Pay-per-swap payment for a reservation
GET  /subscriptions/transactions — Customer's transaction history
"""
import hashlib
import json
import uuid
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field

from app.core.database import get_db
from app.api.v1.deps import require_customer
from app.models.user import User
from app.models.reservation import Reservation, ReservationStatus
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
    is_active: bool
    model_config = {"from_attributes": True}


class SubscriptionOut(BaseModel):
    id: int
    plan_id: int
    plan_name: str
    plan_description: str | None = None
    billing_cycle: BillingCycle
    price_inr: float
    swaps_included: int
    swaps_used: int
    remaining_swaps: int | None  # None = unlimited (when swaps_included == 0)
    started_at: datetime
    expires_at: datetime | None
    is_active: bool
    created_at: datetime
    model_config = {"from_attributes": True}


class SubscribeRequest(BaseModel):
    plan_id: int
    idempotency_key: str | None = Field(None, max_length=100, description="Unique client key to prevent duplicate payment")
    simulate_failure: bool = Field(False, description="Set to true to test simulated payment failure")
    failure_reason: str | None = Field(None, max_length=200, description="Custom failure reason when simulate_failure is true")


class PayPerSwapRequest(BaseModel):
    reservation_id: int
    amount_inr: float | None = Field(None, gt=0, description="Amount to pay. If omitted, uses reservation price.")
    idempotency_key: str | None = Field(None, max_length=100, description="Unique client key to prevent duplicate payment")
    simulate_failure: bool = Field(False, description="Set to true to test simulated payment failure")
    failure_reason: str | None = Field(None, max_length=200)


class TransactionOut(BaseModel):
    id: int
    user_id: int
    transaction_type: TransactionType
    status: TransactionStatus
    amount_inr: float
    description: str
    gateway_reference: str | None
    idempotency_key: str | None
    request_hash: str | None = None
    failure_reason: str | None
    created_at: datetime
    model_config = {"from_attributes": True}


# ── Helper ────────────────────────────────────────────────────────────────────

def _compute_payload_hash(data: dict) -> str:
    """Compute a deterministic SHA-256 hash of canonical request parameters."""
    serialized = json.dumps(data, sort_keys=True, default=str)
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()


def _sub_to_out(sub: UserSubscription) -> SubscriptionOut:
    plan = sub.plan
    remaining = None
    if plan:
        if plan.swaps_included > 0:
            remaining = max(0, plan.swaps_included - sub.swaps_used)
    return SubscriptionOut(
        id=sub.id,
        plan_id=sub.plan_id,
        plan_name=plan.name if plan else f"Plan #{sub.plan_id}",
        plan_description=plan.description if plan else None,
        billing_cycle=plan.billing_cycle if plan else BillingCycle.MONTHLY,
        price_inr=plan.price_inr if plan else 0.0,
        swaps_included=plan.swaps_included if plan else 0,
        swaps_used=sub.swaps_used,
        remaining_swaps=remaining,
        started_at=sub.started_at,
        expires_at=sub.expires_at,
        is_active=sub.is_active,
        created_at=sub.created_at,
    )


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("/plans", response_model=list[PlanOut])
def list_plans(
    db: Session = Depends(get_db),
    _: User = Depends(require_customer),
):
    """List all active subscription plans."""
    return (
        db.query(SubscriptionPlan)
        .filter(SubscriptionPlan.is_active == True)
        .order_by(SubscriptionPlan.price_inr.asc())
        .all()
    )


@router.get("/my", response_model=SubscriptionOut | None)
def my_subscription(
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """
    View the customer's currently active subscription, including remaining swaps and expiry.
    Returns null if customer has no active subscription.
    """
    sub = (
        db.query(UserSubscription)
        .filter(UserSubscription.user_id == current_user.id, UserSubscription.is_active == True)
        .order_by(UserSubscription.created_at.desc())
        .first()
    )
    if not sub:
        return None
    return _sub_to_out(sub)


@router.get("/history", response_model=list[SubscriptionOut])
def subscription_history(
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """View complete subscription purchase history for the customer."""
    subs = (
        db.query(UserSubscription)
        .filter(UserSubscription.user_id == current_user.id)
        .order_by(UserSubscription.created_at.desc())
        .all()
    )
    return [_sub_to_out(s) for s in subs]


@router.post("/subscribe", response_model=TransactionOut, status_code=status.HTTP_201_CREATED)
def subscribe_to_plan(
    body: SubscribeRequest,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """
    Purchase or activate a subscription plan with simulated payment.
    - If simulate_failure is True: records a FAILED transaction and DOES NOT activate subscription.
    - If successful: records a SUCCESS transaction and activates the subscription.
    - Idempotency key prevents duplicate payment processing.
    """
    # 1. Idempotency & payload validation
    current_payload = {
        "action": "subscribe",
        "plan_id": body.plan_id,
        "simulate_failure": body.simulate_failure,
    }
    current_hash = _compute_payload_hash(current_payload)

    if body.idempotency_key:
        existing_txn = db.query(Transaction).filter(
            Transaction.user_id == current_user.id,
            Transaction.idempotency_key == body.idempotency_key.strip(),
        ).first()
        if existing_txn:
            if existing_txn.request_hash and existing_txn.request_hash != current_hash:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Idempotency key has already been used with different request parameters.",
                )
            return existing_txn

    # 2. Lock user record exclusively to prevent concurrent active subscriptions
    user = (
        db.query(User)
        .filter(User.id == current_user.id)
        .with_for_update()
        .first()
    )

    # 3. Validate plan
    plan = db.get(SubscriptionPlan, body.plan_id)
    if not plan or not plan.is_active:
        raise HTTPException(status_code=404, detail="Subscription plan not found or currently inactive")

    # 4. Simulate payment outcome
    gateway_ref = f"SIM-{uuid.uuid4().hex[:12].upper()}"
    if body.simulate_failure:
        pay_status = TransactionStatus.FAILED
        fail_reason = body.failure_reason or "Simulated payment failure: Card declined / Insufficient funds"
    else:
        pay_status = TransactionStatus.SUCCESS
        fail_reason = None

    # 5. Record transaction
    txn = Transaction(
        user_id=current_user.id,
        transaction_type=TransactionType.SUBSCRIPTION,
        status=pay_status,
        amount_inr=plan.price_inr,
        description=f"Subscription: {plan.name} ({plan.billing_cycle.value})",
        gateway_reference=gateway_ref,
        idempotency_key=body.idempotency_key.strip() if body.idempotency_key else None,
        request_hash=current_hash if body.idempotency_key else None,
        failure_reason=fail_reason,
    )
    db.add(txn)

    # 6. BUSINESS RULE: ONLY SUCCESS activates subscription
    if pay_status == TransactionStatus.SUCCESS:
        # Deactivate any existing active subscriptions for this user
        db.query(UserSubscription).filter(
            UserSubscription.user_id == current_user.id,
            UserSubscription.is_active == True,
        ).update({"is_active": False})

        now = datetime.now(timezone.utc)
        if plan.billing_cycle == BillingCycle.MONTHLY:
            expires = now + timedelta(days=30)
        elif plan.billing_cycle == BillingCycle.ANNUAL:
            expires = now + timedelta(days=365)
        else:
            expires = None  # PAY_PER_SWAP

        new_sub = UserSubscription(
            user_id=current_user.id,
            plan_id=plan.id,
            started_at=now,
            expires_at=expires,
            is_active=True,
            swaps_used=0,
        )
        db.add(new_sub)

    db.commit()
    db.refresh(txn)
    return txn


@router.post("/pay-per-swap", response_model=TransactionOut, status_code=status.HTTP_201_CREATED)
def pay_per_swap(
    body: PayPerSwapRequest,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """
    Simulate payment for a single battery swap reservation.
    - Prevents double payment if reservation is already paid.
    - If simulate_failure is True: records FAILED transaction and does not update reservation.
    """
    # 1. Idempotency & payload validation
    current_payload = {
        "action": "pay_per_swap",
        "reservation_id": body.reservation_id,
        "amount_inr": body.amount_inr,
        "simulate_failure": body.simulate_failure,
    }
    current_hash = _compute_payload_hash(current_payload)

    if body.idempotency_key:
        existing_txn = db.query(Transaction).filter(
            Transaction.user_id == current_user.id,
            Transaction.idempotency_key == body.idempotency_key.strip(),
        ).first()
        if existing_txn:
            if existing_txn.request_hash and existing_txn.request_hash != current_hash:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Idempotency key has already been used with different request parameters.",
                )
            return existing_txn

    # 2. Validate reservation ownership and status
    reservation = db.query(Reservation).filter(
        Reservation.id == body.reservation_id,
        Reservation.customer_id == current_user.id,
    ).first()
    if not reservation:
        raise HTTPException(status_code=404, detail="Reservation not found or does not belong to you")

    if reservation.status not in (ReservationStatus.PENDING, ReservationStatus.CONFIRMED, ReservationStatus.CHECKED_IN):
        raise HTTPException(
            status_code=400,
            detail=f"Cannot process payment for reservation with status '{reservation.status.value}'",
        )

    # Check if already paid
    if reservation.transaction_id:
        existing_payment = db.get(Transaction, reservation.transaction_id)
        if existing_payment and existing_payment.status == TransactionStatus.SUCCESS:
            raise HTTPException(
                status_code=400,
                detail=f"Reservation #{reservation.id} is already paid (Transaction ref: {existing_payment.gateway_reference})",
            )

    # 3. Determine amount
    amount = body.amount_inr if body.amount_inr is not None else (reservation.price_amount or 80.0)

    # 4. Simulate payment outcome
    gateway_ref = f"SIM-{uuid.uuid4().hex[:12].upper()}"
    if body.simulate_failure:
        pay_status = TransactionStatus.FAILED
        fail_reason = body.failure_reason or "Simulated payment failure: Insufficient balance"
    else:
        pay_status = TransactionStatus.SUCCESS
        fail_reason = None

    txn = Transaction(
        user_id=current_user.id,
        transaction_type=TransactionType.SWAP,
        status=pay_status,
        amount_inr=amount,
        description=f"Pay-per-swap payment for reservation #{reservation.id}",
        gateway_reference=gateway_ref,
        idempotency_key=body.idempotency_key.strip() if body.idempotency_key else None,
        request_hash=current_hash if body.idempotency_key else None,
        failure_reason=fail_reason,
    )
    db.add(txn)
    db.flush()

    if pay_status == TransactionStatus.SUCCESS:
        reservation.transaction_id = txn.id
        reservation.price_amount = amount

        # If user has an active subscription, increment swaps_used
        active_sub = current_user.active_subscription
        if active_sub:
            active_sub.swaps_used += 1

    db.commit()
    db.refresh(txn)
    return txn


@router.get("/transactions", response_model=list[TransactionOut])
def list_transactions(
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """View payment history and transaction records for the customer."""
    return (
        db.query(Transaction)
        .filter(Transaction.user_id == current_user.id)
        .order_by(Transaction.created_at.desc())
        .all()
    )
