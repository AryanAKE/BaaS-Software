"""
BaaS — Reservation Endpoints
POST   /reservations              — Create reservation (atomic capacity reservation)
GET    /reservations              — List customer's reservations (optional status filter)
GET    /reservations/{id}         — Get reservation details
POST   /reservations/{id}/cancel  — Cancel reservation
PATCH  /reservations/{id}/cancel  — Cancel reservation (alternate method)
GET    /reservations/{id}/swap    — Associated completed swap record
GET    /reservations/history/all  — All completed swaps for customer
"""
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import func
from pydantic import BaseModel, Field

from app.core.database import get_db
from app.core.websocket import emit_event
from app.api.v1.deps import require_customer
from app.models.user import User, Vehicle
from app.models.station import Station, StationSlot, StationStatus, SlotStatus
from app.models.battery import Battery, BatteryStatus
from app.models.reservation import Reservation, ReservationStatus, SwapHistory
from app.models.finance import Transaction

router = APIRouter()

RESERVATION_EXPIRY_HOURS = 2
DEFAULT_PAY_PER_SWAP_INR = 80.0


# ── Schemas ───────────────────────────────────────────────────────────────────

class ReservationCreate(BaseModel):
    station_id: int
    vehicle_id: int
    scheduled_time: datetime | None = Field(
        None, description="ISO 8601 UTC datetime. Defaults to 30 minutes from now if omitted."
    )
    notes: str | None = None


class ReservationOut(BaseModel):
    id: int
    customer_id: int
    station_id: int
    station_name: str | None = None
    station_address: str | None = None
    vehicle_id: int
    vehicle_make: str | None = None
    vehicle_model: str | None = None
    vehicle_license_plate: str | None = None
    vehicle_battery_type: str | None = None
    status: ReservationStatus
    scheduled_time: datetime
    expires_at: datetime
    price_amount: float
    currency: str
    transaction_id: int | None = None
    notes: str | None = None
    created_at: datetime
    model_config = {"from_attributes": True}


class SwapHistoryOut(BaseModel):
    id: int
    reservation_id: int | None
    customer_id: int
    station_id: int
    station_name: str | None = None
    battery_given_id: int | None
    battery_returned_id: int | None
    battery_given_soc: float | None
    battery_returned_soc: float | None
    swap_started_at: datetime
    swap_completed_at: datetime | None
    duration_seconds: int | None
    amount_charged: float
    currency: str
    created_at: datetime
    model_config = {"from_attributes": True}


# ── Helper ────────────────────────────────────────────────────────────────────

def _reservation_to_out(r: Reservation) -> ReservationOut:
    st = r.station
    v = r.vehicle
    return ReservationOut(
        id=r.id,
        customer_id=r.customer_id,
        station_id=r.station_id,
        station_name=st.name if st else None,
        station_address=st.address if st else None,
        vehicle_id=r.vehicle_id,
        vehicle_make=v.make if v else None,
        vehicle_model=v.model if v else None,
        vehicle_license_plate=v.license_plate if v else None,
        vehicle_battery_type=v.battery_type if v else None,
        status=r.status,
        scheduled_time=r.scheduled_time,
        expires_at=r.expires_at,
        price_amount=r.price_amount,
        currency=r.currency,
        transaction_id=r.transaction_id,
        notes=r.notes,
        created_at=r.created_at,
    )


def _swap_to_out(s: SwapHistory) -> SwapHistoryOut:
    st = s.station
    return SwapHistoryOut(
        id=s.id,
        reservation_id=s.reservation_id,
        customer_id=s.customer_id,
        station_id=s.station_id,
        station_name=st.name if st else None,
        battery_given_id=s.battery_given_id,
        battery_returned_id=s.battery_returned_id,
        battery_given_soc=s.battery_given_soc,
        battery_returned_soc=s.battery_returned_soc,
        swap_started_at=s.swap_started_at,
        swap_completed_at=s.swap_completed_at,
        duration_seconds=s.duration_seconds,
        amount_charged=s.amount_charged,
        currency=s.currency,
        created_at=s.created_at,
    )


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.post("", response_model=ReservationOut, status_code=status.HTTP_201_CREATED)
def create_reservation(
    body: ReservationCreate,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """
    Create a reservation that holds station service capacity.
    Uses exclusive row-level locking on the Station row to guarantee that
    concurrent reservation requests never exceed available station capacity.
    """
    # 1. Validate vehicle ownership
    vehicle = db.query(Vehicle).filter(
        Vehicle.id == body.vehicle_id,
        Vehicle.owner_id == current_user.id,
    ).first()
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found or does not belong to your account")

    # 2. Check if customer already has an active reservation for this vehicle
    existing_active = db.query(Reservation).filter(
        Reservation.customer_id == current_user.id,
        Reservation.vehicle_id == body.vehicle_id,
        Reservation.status.in_([ReservationStatus.PENDING, ReservationStatus.CONFIRMED, ReservationStatus.CHECKED_IN]),
    ).first()
    if existing_active:
        raise HTTPException(
            status_code=400,
            detail=f"This vehicle already has an active reservation #{existing_active.id} (Status: {existing_active.status.value}).",
        )

    # 3. Lock the station row exclusively for concurrency protection
    station = (
        db.query(Station)
        .filter(Station.id == body.station_id)
        .with_for_update()
        .first()
    )
    if not station:
        raise HTTPException(status_code=404, detail="Station not found")
    if station.status != StationStatus.ACTIVE:
        raise HTTPException(status_code=400, detail=f"Station is currently {station.status.value} and not accepting reservations")

    # 4. Check vehicle battery type compatibility
    supported = [t.strip() for t in station.supported_battery_types.split(",") if t.strip()]
    if vehicle.battery_type not in supported:
        raise HTTPException(
            status_code=400,
            detail=f"Station does not support battery type '{vehicle.battery_type}'. Supported types: {supported}",
        )

    # 5. Determine slot timing
    now = datetime.now(timezone.utc)
    if body.scheduled_time:
        scheduled = body.scheduled_time
        if scheduled.tzinfo is None:
            scheduled = scheduled.replace(tzinfo=timezone.utc)
        if scheduled < now - timedelta(minutes=5):
            scheduled = now + timedelta(minutes=15)
    else:
        scheduled = now + timedelta(minutes=30)

    expires_at = scheduled + timedelta(hours=RESERVATION_EXPIRY_HOURS)

    # Auto-expire stale pending/confirmed reservations whose expiry window has elapsed
    db.query(Reservation).filter(
        Reservation.station_id == body.station_id,
        Reservation.status.in_([ReservationStatus.PENDING, ReservationStatus.CONFIRMED]),
        Reservation.expires_at <= now,
    ).update({"status": ReservationStatus.EXPIRED}, synchronize_session=False)

    # 6. Check available batteries in physical slots
    ready_slots_count = (
        db.query(func.count(StationSlot.id))
        .filter(
            StationSlot.station_id == body.station_id,
            StationSlot.status == SlotStatus.AVAILABLE,
        )
        .scalar()
        or 0
    )

    # 7. Count active reservations whose time slot window overlaps with requested [scheduled, expires_at]
    overlapping_reservations_count = (
        db.query(func.count(Reservation.id))
        .filter(
            Reservation.station_id == body.station_id,
            Reservation.status.in_([ReservationStatus.PENDING, ReservationStatus.CONFIRMED, ReservationStatus.CHECKED_IN]),
            Reservation.expires_at > now,
            Reservation.scheduled_time < expires_at,
            Reservation.expires_at > scheduled,
        )
        .scalar()
        or 0
    )

    available_capacity = ready_slots_count - overlapping_reservations_count
    if available_capacity <= 0:
        raise HTTPException(
            status_code=409,
            detail="Station capacity fully reserved for this time slot. Please choose another time or station.",
        )

    # 8. Price and notes calculation based on subscription
    active_sub = current_user.active_subscription
    if active_sub and (active_sub.plan.swaps_included == 0 or active_sub.swaps_used < active_sub.plan.swaps_included):
        price_amount = 0.0
        notes = f"Covered by active subscription: {active_sub.plan.name}"
    else:
        price_amount = DEFAULT_PAY_PER_SWAP_INR
        if active_sub and active_sub.plan.swap_discount_pct > 0:
            discount = active_sub.plan.swap_discount_pct
            price_amount = round(price_amount * (1.0 - discount / 100.0), 2)
            notes = f"Pay-per-swap pricing ({discount}% plan discount applied)"
        else:
            notes = "Pay-per-swap pricing (no active subscription quota)"

    if body.notes:
        notes = f"{notes} | {body.notes.strip()}"

    # 9. Create reservation
    reservation = Reservation(
        customer_id=current_user.id,
        station_id=body.station_id,
        vehicle_id=body.vehicle_id,
        status=ReservationStatus.CONFIRMED,
        scheduled_time=scheduled,
        expires_at=expires_at,
        price_amount=price_amount,
        currency="INR",
        notes=notes,
    )
    db.add(reservation)
    db.commit()
    db.refresh(reservation)

    emit_event(
        event_type="reservation.created",
        data={
            "reservation_id": reservation.id,
            "station_id": reservation.station_id,
            "customer_id": current_user.id,
            "customer_name": current_user.full_name,
        },
        channel=f"station:{reservation.station_id}",
    )

    return _reservation_to_out(reservation)


@router.get("", response_model=list[ReservationOut])
def list_reservations(
    status: ReservationStatus | None = None,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """List all reservations for the authenticated customer."""
    query = db.query(Reservation).filter(Reservation.customer_id == current_user.id)
    if status is not None:
        query = query.filter(Reservation.status == status)
    reservations = query.order_by(Reservation.created_at.desc()).all()
    return [_reservation_to_out(r) for r in reservations]


@router.get("/history/all", response_model=list[SwapHistoryOut])
def get_swap_history(
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """Get complete swap history for the authenticated customer."""
    swaps = (
        db.query(SwapHistory)
        .filter(SwapHistory.customer_id == current_user.id)
        .order_by(SwapHistory.created_at.desc())
        .all()
    )
    return [_swap_to_out(s) for s in swaps]


@router.get("/{reservation_id}", response_model=ReservationOut)
def get_reservation(
    reservation_id: int,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """View details of a specific reservation owned by the customer."""
    r = db.query(Reservation).filter(
        Reservation.id == reservation_id,
        Reservation.customer_id == current_user.id,
    ).first()
    if not r:
        raise HTTPException(status_code=404, detail="Reservation not found or does not belong to you")
    return _reservation_to_out(r)


def _do_cancel(reservation_id: int, current_user: User, db: Session) -> Reservation:
    r = db.query(Reservation).filter(
        Reservation.id == reservation_id,
        Reservation.customer_id == current_user.id,
    ).first()
    if not r:
        raise HTTPException(status_code=404, detail="Reservation not found or does not belong to you")

    if r.status not in (ReservationStatus.PENDING, ReservationStatus.CONFIRMED):
        raise HTTPException(
            status_code=400,
            detail=f"Cannot cancel a reservation with status '{r.status.value}'. Only PENDING or CONFIRMED reservations can be cancelled.",
        )

    r.status = ReservationStatus.CANCELLED
    db.commit()
    db.refresh(r)
    return r


@router.post("/{reservation_id}/cancel", response_model=ReservationOut)
def cancel_reservation_post(
    reservation_id: int,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """Cancel an active or pending reservation."""
    r = _do_cancel(reservation_id, current_user, db)
    return _reservation_to_out(r)


@router.patch("/{reservation_id}/cancel", response_model=ReservationOut)
def cancel_reservation_patch(
    reservation_id: int,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """Cancel an active or pending reservation (PATCH method)."""
    r = _do_cancel(reservation_id, current_user, db)
    return _reservation_to_out(r)


@router.get("/{reservation_id}/swap", response_model=SwapHistoryOut | None)
def get_reservation_swap(
    reservation_id: int,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """Retrieve the swap history record associated with this reservation."""
    r = db.query(Reservation).filter(
        Reservation.id == reservation_id,
        Reservation.customer_id == current_user.id,
    ).first()
    if not r:
        raise HTTPException(status_code=404, detail="Reservation not found or does not belong to you")
    if not r.swap_history:
        return None
    return _swap_to_out(r.swap_history)
