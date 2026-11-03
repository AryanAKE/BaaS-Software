"""
BaaS — Battery Passport & Telemetry Endpoints
GET /batteries/{uid}                — Battery passport details
GET /batteries/{uid}/telemetry      — Recent telemetry records
GET /batteries/{uid}/alerts         — Active safety alerts for this battery
"""
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from pydantic import BaseModel

from app.core.database import get_db
from app.api.v1.deps import get_current_user
from app.models.battery import Battery, BatteryTelemetry, BatteryStatus
from app.models.safety import SafetyAlert
from app.models.user import User

router = APIRouter()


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


@router.get("/{battery_uid}", response_model=BatteryPassportOut)
def get_battery_passport(
    battery_uid: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """Retrieve the battery passport (permanent identity + health data)."""
    battery = db.query(Battery).filter(Battery.battery_uid == battery_uid).first()
    if not battery:
        raise HTTPException(status_code=404, detail="Battery not found")
    return battery


@router.get("/{battery_uid}/telemetry", response_model=list[TelemetryOut])
def get_battery_telemetry(
    battery_uid: str,
    limit: int = Query(50, ge=1, le=500),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """Get recent telemetry records for a battery (newest first)."""
    battery = db.query(Battery).filter(Battery.battery_uid == battery_uid).first()
    if not battery:
        raise HTTPException(status_code=404, detail="Battery not found")

    records = (
        db.query(BatteryTelemetry)
        .filter(BatteryTelemetry.battery_id == battery.id)
        .order_by(BatteryTelemetry.recorded_at.desc())
        .limit(limit)
        .all()
    )
    return records


@router.get("/{battery_uid}/alerts", response_model=list[AlertOut])
def get_battery_alerts(
    battery_uid: str,
    active_only: bool = True,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """Get safety alerts for a battery."""
    battery = db.query(Battery).filter(Battery.battery_uid == battery_uid).first()
    if not battery:
        raise HTTPException(status_code=404, detail="Battery not found")

    query = db.query(SafetyAlert).filter(SafetyAlert.battery_id == battery.id)
    if active_only:
        query = query.filter(SafetyAlert.is_resolved == False)
    return query.order_by(SafetyAlert.created_at.desc()).all()
