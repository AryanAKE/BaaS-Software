"""
BaaS — Station Discovery Endpoints
GET /stations               — List stations with live availability
GET /stations/{id}          — Station details + slot availability
GET /stations/{id}/availability — Real-time available battery count
"""
from fastapi import APIRouter, Depends, Query, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func
from pydantic import BaseModel
from typing import List
from datetime import datetime

from app.core.database import get_db
from app.api.v1.deps import get_current_user
from app.models.station import Station, StationSlot, StationStatus, SlotStatus
from app.models.user import User

router = APIRouter()


class SlotOut(BaseModel):
    id: int
    slot_number: int
    status: SlotStatus
    battery_id: int | None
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
    available_batteries: int   # computed — batteries ready for swap
    charging_batteries: int    # computed — batteries currently charging
    updated_at: datetime
    model_config = {"from_attributes": True}


def _compute_availability(station: Station, db: Session) -> dict:
    counts = (
        db.query(StationSlot.status, func.count(StationSlot.id))
        .filter(StationSlot.station_id == station.id)
        .group_by(StationSlot.status)
        .all()
    )
    status_map = {s: c for s, c in counts}
    return {
        "available_batteries": status_map.get(SlotStatus.AVAILABLE, 0),
        "charging_batteries": status_map.get(SlotStatus.CHARGING, 0),
    }


def _station_to_out(station: Station, db: Session) -> StationOut:
    avail = _compute_availability(station, db)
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
        available_batteries=avail["available_batteries"],
        charging_batteries=avail["charging_batteries"],
        updated_at=station.updated_at,
    )


@router.get("", response_model=list[StationOut])
def list_stations(
    city: str | None = None,
    battery_type: str | None = None,
    min_available: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """List all active stations with live availability counts."""
    query = db.query(Station).filter(Station.status == StationStatus.ACTIVE)
    if city:
        query = query.filter(Station.city.ilike(f"%{city}%"))
    if battery_type:
        query = query.filter(Station.supported_battery_types.ilike(f"%{battery_type}%"))

    stations = query.all()
    result = [_station_to_out(s, db) for s in stations]
    if min_available > 0:
        result = [s for s in result if s.available_batteries >= min_available]
    return result


@router.get("/{station_id}", response_model=StationOut)
def get_station(
    station_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    station = db.get(Station, station_id)
    if not station:
        raise HTTPException(status_code=404, detail="Station not found")
    return _station_to_out(station, db)


@router.get("/{station_id}/availability")
def get_station_availability(
    station_id: int,
    battery_type: str | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """Get detailed slot availability, optionally filtered by battery type."""
    station = db.get(Station, station_id)
    if not station:
        raise HTTPException(status_code=404, detail="Station not found")

    slots_query = db.query(StationSlot).filter(StationSlot.station_id == station_id)
    slots = slots_query.all()

    avail = _compute_availability(station, db)
    return {
        "station_id": station_id,
        "station_name": station.name,
        "station_status": station.status,
        "total_slots": station.total_slots,
        "supported_battery_types": [t.strip() for t in station.supported_battery_types.split(",") if t.strip()],
        **avail,
        "reserved_slots": sum(1 for s in slots if s.status == SlotStatus.RESERVED),
        "empty_slots": sum(1 for s in slots if s.status == SlotStatus.EMPTY),
        "fault_slots": sum(1 for s in slots if s.status == SlotStatus.FAULT),
    }
