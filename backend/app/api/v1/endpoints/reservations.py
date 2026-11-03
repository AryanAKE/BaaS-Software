"""
BaaS — Reservation Endpoints
POST /reservations              — Create reservation (reserves station capacity)
GET  /reservations              — Customer's reservation list
GET  /reservations/{id}         — Reservation details
PATCH /reservations/{id}/cancel — Cancel a reservation
GET  /reservations/{id}/swap    — Swap history record linked to this reservation
"""
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import select
from pydantic import BaseModel, Field

from app.core.database import get_db
from app.api.v1.deps import require_customer
from app.models.user import User, Vehicle
from app.models.station import Station, StationSlot, StationStatus, SlotStatus
from app.models.reservation import Reservation, ReservationStatus, SwapHistory
from app.models.finance import Transaction, TransactionType, TransactionStatus

router = APIRouter()

RESERVATION_EXPIRY_HOURS = 2


# ── Schemas ───────────────────────────────────────────────────────────────────

class ReservationCreate(BaseModel):
    station_id: int
    vehicle_id: int
    scheduled_time: datetime = Field(..., description="ISO 8601 UTC datetime")


class ReservationOut(BaseModel):
    id: int
    station_id: int
    vehicle_id: int
    status: ReservationStatus
    scheduled_time: datetime
    expires_at: datetime
    price_amount: float
    currency: str
    created_at: datetime
    model_config = {"from_attributes": True}


class SwapHistoryOut(BaseModel):
    id: int
    station_id: int
    swap_started_at: datetime
    swap_completed_at: datetime | None
    battery_given_soc: float | None
    battery_returned_soc: float | None
    amount_charged: float
    currency: str
    model_config = {"from_attributes": True}


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.post("", response_model=ReservationOut, status_code=status.HTTP_201_CREATED)
def create_reservation(
    body: ReservationCreate,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """
    Create a reservation that holds station capacity (not a specific battery).
    Uses SELECT FOR UPDATE to prevent race-condition double-booking.
    """
    # Validate vehicle belongs to customer
    vehicle = db.query(Vehicle).filter(
        Vehicle.id == body.vehicle_id, Vehicle.owner_id == current_user.id
    ).first()
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found")

    # Validate station exists and is active
    station = db.get(Station, body.station_id)
    if not station or station.status != StationStatus.ACTIVE:
        raise HTTPException(status_code=404, detail="Station not available")

    # Check battery type compatibility
    supported = [t.strip() for t in station.supported_battery_types.split(",") if t.strip()]
    if vehicle.battery_type not in supported:
        raise HTTPException(
            status_code=400,
            detail=f"Station does not support battery type '{vehicle.battery_type}'. Supported: {supported}",
        )

    # Atomic availability check — lock available slots to prevent concurrent booking
    available_slot = (
        db.query(StationSlot)
        .filter(
            StationSlot.station_id == body.station_id,
            StationSlot.status == SlotStatus.AVAILABLE,
        )
        .with_for_update(skip_locked=True)
        .first()
    )

    if not available_slot:
        raise HTTPException(
            status_code=409,
            detail="No available battery capacity at this station right now",
        )

    # Reserve the slot
    available_slot.status = SlotStatus.RESERVED

    scheduled = body.scheduled_time
    if scheduled.tzinfo is None:
        scheduled = scheduled.replace(tzinfo=timezone.utc)

    expires_at = scheduled + timedelta(hours=RESERVATION_EXPIRY_HOURS)

    reservation = Reservation(
        customer_id=current_user.id,
        station_id=body.station_id,
        vehicle_id=body.vehicle_id,
        status=ReservationStatus.CONFIRMED,
        scheduled_time=scheduled,
        expires_at=expires_at,
        price_amount=0.0,  # Will be updated when pay-per-swap transaction is created
        currency="INR",
    )
    db.add(reservation)
    db.commit()
    db.refresh(reservation)
    return reservation


@router.get("", response_model=list[ReservationOut])
def list_reservations(
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    return (
        db.query(Reservation)
        .filter(Reservation.customer_id == current_user.id)
        .order_by(Reservation.created_at.desc())
        .all()
    )


@router.get("/{reservation_id}", response_model=ReservationOut)
def get_reservation(
    reservation_id: int,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    r = db.query(Reservation).filter(
        Reservation.id == reservation_id,
        Reservation.customer_id == current_user.id,
    ).first()
    if not r:
        raise HTTPException(status_code=404, detail="Reservation not found")
    return r


@router.patch("/{reservation_id}/cancel", response_model=ReservationOut)
def cancel_reservation(
    reservation_id: int,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    r = db.query(Reservation).filter(
        Reservation.id == reservation_id,
        Reservation.customer_id == current_user.id,
    ).first()
    if not r:
        raise HTTPException(status_code=404, detail="Reservation not found")
    if r.status not in (ReservationStatus.PENDING, ReservationStatus.CONFIRMED):
        raise HTTPException(status_code=400, detail=f"Cannot cancel a {r.status.value} reservation")

    r.status = ReservationStatus.CANCELLED

    # Release the reserved slot back to AVAILABLE
    slot = (
        db.query(StationSlot)
        .filter(
            StationSlot.station_id == r.station_id,
            StationSlot.status == SlotStatus.RESERVED,
        )
        .first()
    )
    if slot:
        slot.status = SlotStatus.AVAILABLE

    db.commit()
    db.refresh(r)
    return r


@router.get("/{reservation_id}/swap", response_model=SwapHistoryOut | None)
def get_reservation_swap(
    reservation_id: int,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    r = db.query(Reservation).filter(
        Reservation.id == reservation_id,
        Reservation.customer_id == current_user.id,
    ).first()
    if not r:
        raise HTTPException(status_code=404, detail="Reservation not found")
    return r.swap_history


@router.get("/history/all", response_model=list[SwapHistoryOut])
def get_swap_history(
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """Get complete swap history for the current customer."""
    return (
        db.query(SwapHistory)
        .filter(SwapHistory.customer_id == current_user.id)
        .order_by(SwapHistory.created_at.desc())
        .all()
    )
