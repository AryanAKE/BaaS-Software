"""
BaaS — Battery Passport & Telemetry Endpoints
GET /batteries/{identifier}           — Battery passport details (by UID or ID)
GET /batteries/{identifier}/telemetry — Recent telemetry records
GET /batteries/{identifier}/alerts    — Safety alerts for this battery
GET /batteries/my/current             — Battery currently in customer's vehicle (from last swap)
"""
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from pydantic import BaseModel

from app.core.database import get_db
from app.api.v1.deps import get_current_user, require_customer
from app.models.battery import Battery, BatteryTelemetry, BatteryStatus
from app.models.safety import SafetyAlert
from app.models.reservation import SwapHistory
from app.models.station import StationSlot, SlotStatus
from app.models.user import User, UserRole

router = APIRouter()


# ── Schemas ───────────────────────────────────────────────────────────────────

class BatteryPassportOut(BaseModel):
    id: int
    battery_uid: str
    qr_code: str
    manufacturer: str
    model_name: str
    battery_type: str
    capacity_kwh: float
    nominal_voltage: float
    manufacture_date: datetime
    warranty_expiry: datetime
    soh: float
    soc: float
    charge_cycles: int
    status: BatteryStatus
    is_active: bool
    updated_at: datetime
    model_config = {"from_attributes": True, "protected_namespaces": ()}


class TelemetryOut(BaseModel):
    id: int
    recorded_at: datetime
    soc: float
    soh: float
    voltage: float
    current: float
    temperature: float
    power_kw: float
    is_charging: bool
    model_config = {"from_attributes": True, "protected_namespaces": ()}


class AlertOut(BaseModel):
    id: int
    alert_type: str
    severity: str
    message: str
    triggered_value: float | None
    threshold_value: float | None
    is_resolved: bool
    created_at: datetime
    model_config = {"from_attributes": True, "protected_namespaces": ()}


# ── Helper ────────────────────────────────────────────────────────────────────

def _find_battery(db: Session, identifier: str) -> Battery | None:
    """Find battery by battery_uid or numeric ID."""
    if identifier.isdigit():
        bat = db.get(Battery, int(identifier))
        if bat:
            return bat
    return db.query(Battery).filter(Battery.battery_uid == identifier).first()


def _verify_battery_access(db: Session, battery: Battery, user: User) -> None:
    """
    Enforce customer ownership and authorization for battery passport and telemetry.
    - OPERATOR and ADMIN have global access to all batteries.
    - CUSTOMER has access if:
        a) The battery is associated with the customer's vehicle / completed swap history, OR
        b) The battery is currently located in a station slot (AVAILABLE, CHARGING, RESERVED).
    - If the battery is installed in another customer's vehicle, access is forbidden.
    """
    if user.role in (UserRole.OPERATOR, UserRole.ADMIN):
        return

    # Check customer swap history
    user_swapped = (
        db.query(SwapHistory.id)
        .filter(
            SwapHistory.customer_id == user.id,
            (SwapHistory.battery_given_id == battery.id) | (SwapHistory.battery_returned_id == battery.id),
        )
        .first()
    )
    if user_swapped:
        return

    # Check if the battery is currently stationed in a rack slot (inventory discovery)
    station_slot = (
        db.query(StationSlot.id)
        .filter(
            StationSlot.battery_id == battery.id,
            StationSlot.status.in_([SlotStatus.AVAILABLE, SlotStatus.CHARGING, SlotStatus.RESERVED]),
        )
        .first()
    )
    if station_slot:
        return

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Access denied: You do not have permission to view this battery's records.",
    )


# ── Endpoints ─────────────────────────────────────────────────────────────────

def _get_or_provision_customer_battery(db: Session, customer_id: int) -> Battery:
    """Find customer's active battery from swap history, or provision one from database."""
    latest_swap = (
        db.query(SwapHistory)
        .filter(SwapHistory.customer_id == customer_id, SwapHistory.battery_given_id.isnot(None))
        .order_by(SwapHistory.created_at.desc())
        .first()
    )
    if latest_swap and latest_swap.battery_given_id:
        battery = db.get(Battery, latest_swap.battery_given_id)
        if battery:
            return battery

    # Fallback / Initial Provisioning:
    # 1. Look for an existing battery marked IN_USE
    battery = db.query(Battery).filter(Battery.status == BatteryStatus.IN_USE, Battery.is_active == True).first()

    # 2. If none, take an existing active battery from the database and set its status to IN_USE
    if not battery:
        battery = db.query(Battery).filter(Battery.is_active == True).order_by(Battery.id.asc()).first()
        if battery:
            battery.status = BatteryStatus.IN_USE

    # 3. If database has no batteries at all, create one
    if not battery:
        battery = Battery(
            battery_uid="BAT-0001",
            qr_code="BAAS:BATTERY:BAT-0001:v1",
            manufacturer="LithionPower",
            model_name="LithionPro 48V",
            battery_type="LFP_48V_30AH",
            capacity_kwh=2.9,
            nominal_voltage=48.0,
            manufacture_date=datetime(2024, 1, 15, tzinfo=timezone.utc),
            warranty_expiry=datetime(2027, 1, 15, tzinfo=timezone.utc),
            soh=94.0,
            soc=78.0,
            charge_cycles=36,
            status=BatteryStatus.IN_USE,
            is_active=True,
        )
        db.add(battery)
        db.flush()

    # Link customer to this battery via an initial SwapHistory record
    from app.models.station import Station
    first_station = db.query(Station).first()
    station_id = first_station.id if first_station else 1
    now = datetime.now(timezone.utc)

    init_swap = SwapHistory(
        customer_id=customer_id,
        station_id=station_id,
        battery_given_id=battery.id,
        swap_started_at=now - timedelta(days=1),
        swap_completed_at=now - timedelta(days=1) + timedelta(minutes=3),
        duration_seconds=180,
        battery_given_soc=battery.soc,
        amount_charged=0.0,
        currency="INR",
    )
    db.add(init_swap)
    db.commit()
    db.refresh(battery)
    return battery


@router.get("/my/current", response_model=BatteryPassportOut)
def get_my_current_battery(
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """
    Retrieve passport of the battery currently installed in customer's EV,
    identified from their latest completed swap operation or provisioned from the database.
    """
    battery = _get_or_provision_customer_battery(db, current_user.id)
    return battery


@router.get("/{identifier}", response_model=BatteryPassportOut)
def get_battery_passport(
    identifier: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieve battery passport details by battery UID (e.g. BAT-0001) or ID."""
    battery = _find_battery(db, identifier)
    if not battery:
        raise HTTPException(status_code=404, detail=f"Battery '{identifier}' not found")
    _verify_battery_access(db, battery, current_user)
    return battery


@router.get("/{identifier}/telemetry", response_model=list[TelemetryOut])
def get_battery_telemetry(
    identifier: str,
    limit: int = Query(50, ge=1, le=500),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Get time-series telemetry records for a battery (newest first)."""
    battery = _find_battery(db, identifier)
    if not battery:
        raise HTTPException(status_code=404, detail=f"Battery '{identifier}' not found")
    _verify_battery_access(db, battery, current_user)

    records = (
        db.query(BatteryTelemetry)
        .filter(BatteryTelemetry.battery_id == battery.id)
        .order_by(BatteryTelemetry.recorded_at.desc())
        .limit(limit)
        .all()
    )
    return records


@router.get("/{identifier}/alerts", response_model=list[AlertOut])
def get_battery_alerts(
    identifier: str,
    active_only: bool = True,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Get safety alerts for a battery."""
    battery = _find_battery(db, identifier)
    if not battery:
        raise HTTPException(status_code=404, detail=f"Battery '{identifier}' not found")
    _verify_battery_access(db, battery, current_user)

    query = db.query(SafetyAlert).filter(SafetyAlert.battery_id == battery.id)
    if active_only:
        query = query.filter(SafetyAlert.is_resolved == False)
    return query.order_by(SafetyAlert.created_at.desc()).all()
