"""
BaaS — Station Discovery & Availability Endpoints
GET /stations                   — List active stations with computed availability
GET /stations/{id}              — Single station details
GET /stations/{id}/availability — Real-time slot breakdown and reservation capacity
"""
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends, Query, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func
from pydantic import BaseModel
from typing import List

from app.core.database import get_db
from app.api.v1.deps import get_current_user
from app.models.station import Station, StationSlot, StationStatus, SlotStatus
from app.models.battery import Battery, BatteryStatus
from app.models.reservation import Reservation, ReservationStatus
from app.models.user import User

router = APIRouter()


# ── Schemas ───────────────────────────────────────────────────────────────────

class SlotDetailOut(BaseModel):
    id: int
    slot_number: int
    status: SlotStatus
    battery_id: int | None
    battery_uid: str | None = None
    battery_type: str | None = None
    battery_soc: float | None = None
    model_config = {"from_attributes": True}


class StationOut(BaseModel):
    id: int
    name: str
    address: str
    city: str
    state: str
    latitude: float
    longitude: float
    status: StationStatus
    total_slots: int
    supported_battery_types: list[str]
    image_url: str | None
    available_batteries: int   # batteries currently charged and ready in rack
    charging_batteries: int    # batteries currently charging in rack
    active_reservations: int   # reservations currently holding capacity
    available_capacity: int    # net remaining capacity available for new bookings
    operator_name: str | None = None
    operator_email: str | None = None
    updated_at: datetime
    model_config = {"from_attributes": True}


class StationAvailabilityOut(BaseModel):
    station_id: int
    station_name: str
    station_status: StationStatus
    total_slots: int
    supported_battery_types: list[str]
    available_batteries: int
    charging_batteries: int
    active_reservations: int
    available_capacity: int
    reserved_slots: int
    empty_slots: int
    fault_slots: int
    slots: list[SlotDetailOut]


# ── Helper Functions ──────────────────────────────────────────────────────────

def _compute_station_metrics(station: Station, db: Session, target_time: datetime | None = None) -> dict:
    """Compute real-time inventory counts and available capacity for a station."""
    # Count slots by status
    counts = (
        db.query(StationSlot.status, func.count(StationSlot.id))
        .filter(StationSlot.station_id == station.id)
        .group_by(StationSlot.status)
        .all()
    )
    status_map = {s: c for s, c in counts}

    available_batteries = status_map.get(SlotStatus.AVAILABLE, 0)
    charging_batteries = status_map.get(SlotStatus.CHARGING, 0)

    now = datetime.now(timezone.utc)
    slot_start = target_time if target_time else now
    if slot_start.tzinfo is None:
        slot_start = slot_start.replace(tzinfo=timezone.utc)
    slot_end = slot_start + timedelta(hours=2)

    # Count active reservations overlapping this time slot window
    active_reservations = (
        db.query(func.count(Reservation.id))
        .filter(
            Reservation.station_id == station.id,
            Reservation.status.in_([ReservationStatus.PENDING, ReservationStatus.CONFIRMED, ReservationStatus.CHECKED_IN]),
            Reservation.expires_at > now,
            Reservation.scheduled_time < slot_end,
            Reservation.expires_at > slot_start,
        )
        .scalar()
        or 0
    )

    available_capacity = max(0, available_batteries - active_reservations)

    return {
        "available_batteries": available_batteries,
        "charging_batteries": charging_batteries,
        "active_reservations": active_reservations,
        "available_capacity": available_capacity,
        "reserved_slots": status_map.get(SlotStatus.RESERVED, 0),
        "empty_slots": status_map.get(SlotStatus.EMPTY, 0),
        "fault_slots": status_map.get(SlotStatus.FAULT, 0),
    }


def _station_to_out(station: Station, db: Session) -> StationOut:
    metrics = _compute_station_metrics(station, db)
    op = db.get(User, station.operator_id) if station.operator_id else None
    return StationOut(
        id=station.id,
        name=station.name,
        address=station.address,
        city=station.city,
        state=station.state,
        latitude=station.latitude,
        longitude=station.longitude,
        status=station.status,
        total_slots=station.total_slots,
        supported_battery_types=[t.strip() for t in station.supported_battery_types.split(",") if t.strip()],
        image_url=station.image_url,
        available_batteries=metrics["available_batteries"],
        charging_batteries=metrics["charging_batteries"],
        active_reservations=metrics["active_reservations"],
        available_capacity=metrics["available_capacity"],
        operator_name=op.full_name if op else None,
        operator_email=op.email if op else None,
        updated_at=station.updated_at,
    )


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("", response_model=list[StationOut])
def list_stations(
    city: str | None = None,
    battery_type: str | None = None,
    min_available: int = Query(0, ge=0),
    status: StationStatus | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """
    List stations with dynamic database-driven availability metrics.
    Optionally filter by city, supported battery type, minimum available capacity, or status.
    """
    query = db.query(Station)
    if status is not None:
        query = query.filter(Station.status == status)
    else:
        query = query.filter(Station.status == StationStatus.ACTIVE)

    if city:
        query = query.filter(Station.city.ilike(f"%{city.strip()}%"))
    if battery_type:
        query = query.filter(Station.supported_battery_types.ilike(f"%{battery_type.strip()}%"))

    stations = query.order_by(Station.name.asc()).all()
    result = [_station_to_out(s, db) for s in stations]

    if min_available > 0:
        result = [s for s in result if s.available_capacity >= min_available]

    return result


@router.get("/{station_id}", response_model=StationOut)
def get_station(
    station_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """View details of a specific station."""
    station = db.get(Station, station_id)
    if not station:
        raise HTTPException(status_code=404, detail="Station not found")
    return _station_to_out(station, db)


@router.get("/{station_id}/availability", response_model=StationAvailabilityOut)
def get_station_availability(
    station_id: int,
    target_time: str | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """
    Get full slot-by-slot inventory breakdown and capacity details for a station.
    Optionally provide target_time (ISO string) to check capacity for a specific time window.
    """
    station = db.get(Station, station_id)
    if not station:
        raise HTTPException(status_code=404, detail="Station not found")

    parsed_target: datetime | None = None
    if target_time:
        try:
            # Handle URL-decoded space instead of + in timezone offset
            clean_time = target_time.replace(" ", "+")
            parsed_target = datetime.fromisoformat(clean_time)
            if parsed_target.tzinfo is None:
                parsed_target = parsed_target.replace(tzinfo=timezone.utc)
        except Exception:
            raise HTTPException(status_code=400, detail="Invalid target_time format. Use ISO 8601 (e.g. 2026-11-06T12:00:00Z).")

    metrics = _compute_station_metrics(station, db, target_time=parsed_target)

    # Fetch slots with battery details
    slots = (
        db.query(StationSlot)
        .filter(StationSlot.station_id == station_id)
        .order_by(StationSlot.slot_number.asc())
        .all()
    )

    slot_list: list[SlotDetailOut] = []
    for slot in slots:
        bat = slot.battery
        slot_list.append(
            SlotDetailOut(
                id=slot.id,
                slot_number=slot.slot_number,
                status=slot.status,
                battery_id=slot.battery_id,
                battery_uid=bat.battery_uid if bat else None,
                battery_type=bat.battery_type if bat else None,
                battery_soc=bat.soc if bat else None,
            )
        )

    return StationAvailabilityOut(
        station_id=station.id,
        station_name=station.name,
        station_status=station.status,
        total_slots=station.total_slots,
        supported_battery_types=[t.strip() for t in station.supported_battery_types.split(",") if t.strip()],
        available_batteries=metrics["available_batteries"],
        charging_batteries=metrics["charging_batteries"],
        active_reservations=metrics["active_reservations"],
        available_capacity=metrics["available_capacity"],
        reserved_slots=metrics["reserved_slots"],
        empty_slots=metrics["empty_slots"],
        fault_slots=metrics["fault_slots"],
        slots=slot_list,
    )
