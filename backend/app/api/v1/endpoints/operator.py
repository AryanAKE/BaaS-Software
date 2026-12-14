"""
BaaS — Station Operator & Fleet Control Center Endpoints (Phase 2)
Provides station monitoring, rack/slot hardware management, customer check-in & swap execution,
walk-in swaps, battery fleet telemetry, safety alert triage, charging session logs, and diagnostics.
"""
import uuid
from datetime import datetime, timezone, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.api.v1.deps import require_operator
from app.core.database import get_db
from app.core.websocket import emit_event
from app.models.battery import Battery, BatteryStatus, BatteryTelemetry
from app.models.finance import Transaction, TransactionStatus, TransactionType, UserSubscription
from app.models.reservation import Reservation, ReservationStatus, SwapHistory
from app.models.safety import AlertSeverity, AlertType, ChargingSession, SafetyAlert
from app.models.service_request import DeliveryStatus, ServiceRequest
from app.models.station import SlotStatus, Station, StationSlot, StationStatus
from app.models.user import User, UserRole, Vehicle
from simulator.virtual_bms import SOH_WARNING, check_safety, tick_all_batteries

router = APIRouter()

DEFAULT_PAY_PER_SWAP_INR = 80.0


# ── Schemas ───────────────────────────────────────────────────────────────────

class StationStatusUpdate(BaseModel):
    status: StationStatus


class SlotActionRequest(BaseModel):
    action: Literal[
        "START_CHARGING",
        "MARK_AVAILABLE",
        "MARK_FAULT",
        "CLEAR_FAULT",
        "EJECT_BATTERY",
        "DOCK_BATTERY",
    ]
    battery_uid: str | None = None
    reason: str | None = None


class CompleteSwapRequest(BaseModel):
    outgoing_slot_id: int | None = None
    returned_battery_uid: str | None = None
    returned_battery_soc: float = Field(22.0, ge=0.0, le=100.0)
    return_slot_id: int | None = None


class CancelReservationRequest(BaseModel):
    reason: str | None = None


class WalkInSwapRequest(BaseModel):
    station_id: int
    customer_id: int
    vehicle_id: int
    outgoing_slot_id: int | None = None
    returned_battery_uid: str | None = None
    returned_battery_soc: float = Field(22.0, ge=0.0, le=100.0)


class BatteryCreateRequest(BaseModel):
    battery_uid: str = Field(..., min_length=3, max_length=50)
    manufacturer: str = Field("LithionPower", min_length=2, max_length=150)
    model_name: str = Field("LithionPro 48V", min_length=2, max_length=150)
    battery_type: str = Field("LFP_48V_30AH", min_length=2, max_length=50)
    capacity_kwh: float = Field(1.44, gt=0)
    nominal_voltage: float = Field(48.0, gt=0)
    soc: float = Field(100.0, ge=0.0, le=100.0)
    soh: float = Field(100.0, ge=0.0, le=100.0)
    station_id: int | None = None
    slot_id: int | None = None


class BatteryStatusUpdate(BaseModel):
    status: BatteryStatus


class FaultInjectRequest(BaseModel):
    battery_uid: str
    fault_type: Literal["OVER_TEMPERATURE", "OVER_VOLTAGE", "UNDER_VOLTAGE", "OVER_CURRENT"]
    value: float | None = None


class DeliveryStatusUpdate(BaseModel):
    status: DeliveryStatus


class OperatorReservationCreate(BaseModel):
    station_id: int
    customer_id: int
    vehicle_id: int
    scheduled_offset_minutes: int = Field(15, ge=0, le=1440)
    notes: str | None = None


# ── Helpers ───────────────────────────────────────────────────────────────────

def _scoped_station_id(current_user: User, requested_station_id: int | None) -> int | None:
    """Restrict station-scoped operator logins to their assigned station."""
    locked_sid = getattr(current_user, "_token_station_id", None)
    if locked_sid is None:
        return requested_station_id
    locked_int = int(locked_sid)
    if requested_station_id is not None and int(requested_station_id) != locked_int:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access restricted to your logged-in station",
        )
    return locked_int


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


def _latest_telemetry_map(db: Session, battery_ids: list[int]) -> dict[int, BatteryTelemetry]:
    if not battery_ids:
        return {}
    subq = (
        db.query(
            BatteryTelemetry.battery_id,
            func.max(BatteryTelemetry.id).label("max_id"),
        )
        .filter(BatteryTelemetry.battery_id.in_(battery_ids))
        .group_by(BatteryTelemetry.battery_id)
        .subquery()
    )
    rows = (
        db.query(BatteryTelemetry)
        .join(subq, BatteryTelemetry.id == subq.c.max_id)
        .all()
    )
    return {r.battery_id: r for r in rows}


def _open_alert_counts_map(db: Session, battery_ids: list[int]) -> dict[int, int]:
    if not battery_ids:
        return {}
    rows = (
        db.query(SafetyAlert.battery_id, func.count(SafetyAlert.id))
        .filter(SafetyAlert.battery_id.in_(battery_ids), SafetyAlert.is_resolved == False)
        .group_by(SafetyAlert.battery_id)
        .all()
    )
    return {bid: cnt for bid, cnt in rows}


def _customer_current_battery(db: Session, customer_id: int) -> Battery | None:
    latest_swap = (
        db.query(SwapHistory)
        .filter(SwapHistory.customer_id == customer_id, SwapHistory.battery_given_id.isnot(None))
        .order_by(SwapHistory.created_at.desc())
        .first()
    )
    if latest_swap and latest_swap.battery_given_id:
        bat = db.get(Battery, latest_swap.battery_given_id)
        if bat and bat.status == BatteryStatus.IN_USE:
            return bat
    return None


def _station_metrics(db: Session, station: Station) -> dict:
    now = _utc_now()
    counts = (
        db.query(StationSlot.status, func.count(StationSlot.id))
        .filter(StationSlot.station_id == station.id)
        .group_by(StationSlot.status)
        .all()
    )
    status_map = {s: c for s, c in counts}

    available_batteries = status_map.get(SlotStatus.AVAILABLE, 0)
    charging_batteries = status_map.get(SlotStatus.CHARGING, 0)
    reserved_slots = status_map.get(SlotStatus.RESERVED, 0)
    empty_slots = status_map.get(SlotStatus.EMPTY, 0)
    fault_slots = status_map.get(SlotStatus.FAULT, 0)

    active_reservations = (
        db.query(func.count(Reservation.id))
        .filter(
            Reservation.station_id == station.id,
            Reservation.status.in_([ReservationStatus.PENDING, ReservationStatus.CONFIRMED, ReservationStatus.CHECKED_IN]),
            Reservation.expires_at > now,
        )
        .scalar()
        or 0
    )

    slot_battery_ids = [
        bid for (bid,) in db.query(StationSlot.battery_id)
        .filter(StationSlot.station_id == station.id, StationSlot.battery_id.isnot(None))
        .all()
    ]
    open_alerts = (
        db.query(func.count(SafetyAlert.id))
        .filter(SafetyAlert.battery_id.in_(slot_battery_ids), SafetyAlert.is_resolved == False)
        .scalar()
        if slot_battery_ids
        else 0
    )

    return {
        "available_batteries": available_batteries,
        "charging_batteries": charging_batteries,
        "reserved_slots": reserved_slots,
        "empty_slots": empty_slots,
        "fault_slots": fault_slots,
        "active_reservations": active_reservations,
        "available_capacity": max(0, available_batteries - active_reservations),
        "open_alerts": open_alerts or 0,
    }


def _close_open_charging_session(db: Session, battery: Battery, now: datetime) -> None:
    session = (
        db.query(ChargingSession)
        .filter(ChargingSession.battery_id == battery.id, ChargingSession.is_completed == False)
        .order_by(ChargingSession.started_at.desc())
        .first()
    )
    if session:
        session.is_completed = True
        session.completed_at = now
        session.soc_end = battery.soc
        delta_pct = max(0.0, battery.soc - session.soc_start)
        session.energy_delivered_kwh = round((delta_pct / 100.0) * battery.capacity_kwh, 3)


def _open_charging_session(db: Session, battery: Battery, slot: StationSlot, now: datetime) -> None:
    existing = (
        db.query(ChargingSession)
        .filter(ChargingSession.battery_id == battery.id, ChargingSession.is_completed == False)
        .first()
    )
    if not existing:
        db.add(
            ChargingSession(
                battery_id=battery.id,
                station_id=slot.station_id,
                slot_id=slot.id,
                started_at=now,
                soc_start=battery.soc,
                energy_delivered_kwh=0.0,
                is_completed=False,
            )
        )


def _perform_physical_swap(
    db: Session,
    *,
    station: Station,
    customer: User,
    vehicle: Vehicle,
    outgoing_slot_id: int | None,
    returned_battery_uid: str | None,
    returned_battery_soc: float,
    return_slot_id: int | None,
    reservation: Reservation | None,
    price_amount: float,
    allow_fallback_type: bool = False,
) -> dict:
    """Shared atomic swap execution used by both reservation swaps and walk-in swaps."""
    now = _utc_now()

    # 1. Pick or validate outgoing slot with compatible AVAILABLE battery
    if outgoing_slot_id is not None:
        out_slot = (
            db.query(StationSlot)
            .filter(StationSlot.id == outgoing_slot_id, StationSlot.station_id == station.id)
            .first()
        )
        if not out_slot:
            raise HTTPException(status_code=404, detail="Selected outgoing rack slot not found at this station")
        if out_slot.status != SlotStatus.AVAILABLE or not out_slot.battery:
            raise HTTPException(status_code=400, detail=f"Slot #{out_slot.slot_number} does not hold an AVAILABLE battery")
        if out_slot.battery.battery_type != vehicle.battery_type:
            raise HTTPException(
                status_code=400,
                detail=f"Battery {out_slot.battery.battery_uid} ({out_slot.battery.battery_type}) is incompatible with vehicle ({vehicle.battery_type})",
            )
    else:
        candidate_slots = (
            db.query(StationSlot)
            .join(Battery, StationSlot.battery_id == Battery.id)
            .filter(
                StationSlot.station_id == station.id,
                StationSlot.status == SlotStatus.AVAILABLE,
                Battery.battery_type == vehicle.battery_type,
                Battery.is_active == True,
            )
            .order_by(Battery.soc.desc(), StationSlot.slot_number.asc())
            .all()
        )
        if not candidate_slots and allow_fallback_type:
            candidate_slots = (
                db.query(StationSlot)
                .join(Battery, StationSlot.battery_id == Battery.id)
                .filter(
                    StationSlot.station_id == station.id,
                    StationSlot.status == SlotStatus.AVAILABLE,
                    Battery.is_active == True,
                )
                .order_by(Battery.soc.desc(), StationSlot.slot_number.asc())
                .all()
            )
        if not candidate_slots:
            raise HTTPException(
                status_code=409,
                detail=f"No charged {vehicle.battery_type} battery available in station rack",
            )
        out_slot = candidate_slots[0]

    given_battery = out_slot.battery
    given_soc = given_battery.soc

    # 2. Identify returned depleted battery from customer vehicle (optional)
    returned_battery: Battery | None = None
    if returned_battery_uid and returned_battery_uid.strip():
        uid_clean = returned_battery_uid.strip()
        returned_battery = db.query(Battery).filter(Battery.battery_uid == uid_clean).first()
        if not returned_battery:
            raise HTTPException(status_code=404, detail=f"Returned battery '{uid_clean}' not found in registry")
        if returned_battery.id == given_battery.id:
            raise HTTPException(status_code=400, detail="Returned battery cannot be the same as the outgoing battery")
        if returned_battery.current_slot and returned_battery.current_slot.id != out_slot.id:
            raise HTTPException(
                status_code=400,
                detail=f"Battery '{uid_clean}' is already docked in Station #{returned_battery.current_slot.station_id} Slot #{returned_battery.current_slot.slot_number}",
            )
    else:
        in_use_bat = _customer_current_battery(db, customer.id)
        if in_use_bat and in_use_bat.id != given_battery.id and not in_use_bat.current_slot:
            returned_battery = in_use_bat

    # 3. Release outgoing battery to customer vehicle
    _close_open_charging_session(db, given_battery, now)
    given_battery.status = BatteryStatus.IN_USE
    out_slot.battery_id = None
    out_slot.status = SlotStatus.EMPTY

    # 4. Dock returned battery into rack slot for charging (if returned battery exists)
    if returned_battery:
        target_slot = out_slot
        if return_slot_id is not None and return_slot_id != out_slot.id:
            custom_slot = (
                db.query(StationSlot)
                .filter(StationSlot.id == return_slot_id, StationSlot.station_id == station.id)
                .first()
            )
            if not custom_slot or custom_slot.status != SlotStatus.EMPTY:
                raise HTTPException(status_code=400, detail="Selected return rack slot is not EMPTY")
            target_slot = custom_slot

        returned_battery.soc = round(returned_battery_soc, 1)
        returned_battery.charge_cycles += 1
        if returned_battery.soh < SOH_WARNING:
            returned_battery.status = BatteryStatus.FAULTY
            target_slot.status = SlotStatus.FAULT
        elif returned_battery.soc >= 95.0:
            returned_battery.status = BatteryStatus.AVAILABLE
            target_slot.status = SlotStatus.AVAILABLE
        else:
            returned_battery.status = BatteryStatus.CHARGING
            target_slot.status = SlotStatus.CHARGING
            _open_charging_session(db, returned_battery, target_slot, now)

        target_slot.battery_id = returned_battery.id
        db.flush()

        # Log initial BMS telemetry snapshot upon dock
        db.add(
            BatteryTelemetry(
                battery_id=returned_battery.id,
                recorded_at=now,
                soc=returned_battery.soc,
                soh=returned_battery.soh,
                voltage=round(48.0 + (returned_battery.soc / 100.0) * 5.2, 2),
                current=20.0 if returned_battery.status == BatteryStatus.CHARGING else 0.0,
                temperature=31.5,
                power_kw=1.02 if returned_battery.status == BatteryStatus.CHARGING else 0.0,
                is_charging=(returned_battery.status == BatteryStatus.CHARGING),
            )
        )

    # 5. Update reservation & subscription quota
    active_sub = (
        db.query(UserSubscription)
        .filter(UserSubscription.user_id == customer.id, UserSubscription.is_active == True)
        .first()
    )
    if active_sub and price_amount == 0.0:
        active_sub.swaps_used += 1

    started_at = _as_utc(reservation.updated_at) if reservation and reservation.status == ReservationStatus.CHECKED_IN else now - timedelta(seconds=145)
    if started_at is None or started_at > now:
        started_at = now - timedelta(seconds=145)
    duration_seconds = max(45, min(900, int((now - started_at).total_seconds())))

    if reservation:
        reservation.status = ReservationStatus.COMPLETED

    # 6. Create permanent SwapHistory record
    swap = SwapHistory(
        reservation_id=reservation.id if reservation else None,
        customer_id=customer.id,
        station_id=station.id,
        battery_given_id=given_battery.id,
        battery_returned_id=returned_battery.id if returned_battery else None,
        swap_started_at=started_at,
        swap_completed_at=now,
        duration_seconds=duration_seconds,
        battery_given_soc=given_soc,
        battery_returned_soc=returned_battery.soc if returned_battery else returned_battery_soc,
        amount_charged=price_amount,
        currency="INR",
    )
    db.add(swap)
    db.commit()
    db.refresh(swap)

    # 7. Real-time WebSocket broadcasts
    emit_event(
        event_type="swap.completed",
        data={
            "swap_id": swap.id,
            "reservation_id": reservation.id if reservation else None,
            "station_id": station.id,
            "station_name": station.name,
            "battery_given_uid": given_battery.battery_uid,
            "battery_given_soc": given_soc,
            "battery_returned_uid": returned_battery.battery_uid if returned_battery else None,
            "duration_seconds": duration_seconds,
            "completed_at": now.isoformat(),
        },
        channel=f"user:{customer.id}",
    )
    emit_event(
        event_type="station.availability.changed",
        data={
            "station_id": station.id,
            "slot_number": out_slot.slot_number,
            "battery_given_uid": given_battery.battery_uid,
            "swap_id": swap.id,
        },
        channel=f"station:{station.id}",
    )

    return {
        "swap_id": swap.id,
        "reservation_id": reservation.id if reservation else None,
        "station_id": station.id,
        "station_name": station.name,
        "customer_name": customer.full_name,
        "vehicle_plate": vehicle.license_plate,
        "battery_given_uid": given_battery.battery_uid,
        "battery_given_soc": given_soc,
        "battery_returned_uid": returned_battery.battery_uid if returned_battery else None,
        "battery_returned_soc": returned_battery.soc if returned_battery else None,
        "duration_seconds": duration_seconds,
        "amount_charged": price_amount,
        "completed_at": now,
    }


# ── Endpoints: Overview & Stations ────────────────────────────────────────────

@router.get("/overview")
def get_operator_overview(
    station_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_operator),
):
    """Aggregate KPIs for the Station Operator Command Center."""
    station_id = _scoped_station_id(current_user, station_id)
    now = _utc_now()
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)

    stations_q = db.query(Station)
    if station_id is not None:
        stations_q = stations_q.filter(Station.id == station_id)
    stations = stations_q.order_by(Station.id.asc()).all()
    selected_station = None
    if station_id is not None:
        selected_station = db.get(Station, station_id)
        if not selected_station:
            raise HTTPException(status_code=404, detail="Station not found")

    slot_query = db.query(StationSlot)
    res_query = db.query(Reservation)
    swap_query = db.query(SwapHistory)
    if selected_station:
        slot_query = slot_query.filter(StationSlot.station_id == selected_station.id)
        res_query = res_query.filter(Reservation.station_id == selected_station.id)
        swap_query = swap_query.filter(SwapHistory.station_id == selected_station.id)

    slots = slot_query.all()
    slot_counts = {s: 0 for s in SlotStatus}
    slot_battery_ids = []
    for sl in slots:
        slot_counts[sl.status] = slot_counts.get(sl.status, 0) + 1
        if sl.battery_id:
            slot_battery_ids.append(sl.battery_id)

    latest_telem = _latest_telemetry_map(db, slot_battery_ids)
    total_power_kw = round(
        sum(t.power_kw for t in latest_telem.values() if t.is_charging),
        2,
    )

    total_slots = len(slots)
    occupied_slots = total_slots - slot_counts[SlotStatus.EMPTY]
    utilization_pct = round((occupied_slots / total_slots) * 100, 1) if total_slots else 0.0

    # Queue counts
    pending_count = res_query.filter(Reservation.status == ReservationStatus.PENDING, Reservation.expires_at > now).count()
    confirmed_count = res_query.filter(Reservation.status == ReservationStatus.CONFIRMED, Reservation.expires_at > now).count()
    checked_in_count = res_query.filter(Reservation.status == ReservationStatus.CHECKED_IN).count()

    all_swaps = swap_query.all()
    today_swaps = [s for s in all_swaps if _as_utc(s.created_at) and _as_utc(s.created_at) >= today_start]
    durations = [s.duration_seconds for s in all_swaps if s.duration_seconds]
    avg_duration = round(sum(durations) / len(durations)) if durations else 0

    # Batteries fleet summary
    batteries = db.query(Battery).all()
    bat_counts = {b: 0 for b in BatteryStatus}
    for b in batteries:
        bat_counts[b.status] = bat_counts.get(b.status, 0) + 1
    avg_soh = round(sum(b.soh for b in batteries) / len(batteries), 1) if batteries else 100.0

    # Alerts
    alert_query = db.query(SafetyAlert).filter(SafetyAlert.is_resolved == False)
    if selected_station:
        alert_query = alert_query.filter(SafetyAlert.battery_id.in_(slot_battery_ids)) if slot_battery_ids else alert_query.filter(SafetyAlert.id == -1)
    open_alerts_list = alert_query.all()
    critical_alerts = sum(1 for a in open_alerts_list if a.severity == AlertSeverity.CRITICAL)
    warning_alerts = sum(1 for a in open_alerts_list if a.severity == AlertSeverity.WARNING)

    # Revenue
    tx_success = db.query(Transaction).filter(Transaction.status == TransactionStatus.SUCCESS).all()
    total_revenue_inr = round(sum(t.amount_inr for t in tx_success), 2)
    today_revenue_inr = round(
        sum(t.amount_inr for t in tx_success if _as_utc(t.created_at) and _as_utc(t.created_at) >= today_start),
        2,
    )
    active_subs_count = db.query(UserSubscription).filter(UserSubscription.is_active == True).count()

    # 7-day swap activity chart
    daily_buckets = []
    for days_ago in range(6, -1, -1):
        day = (now - timedelta(days=days_ago)).date()
        count = sum(
            1 for s in all_swaps
            if _as_utc(s.created_at) and _as_utc(s.created_at).date() == day
        )
        daily_buckets.append({
            "label": day.strftime("%a"),
            "date": day.isoformat(),
            "swaps": count,
        })

    return {
        "stations_summary": {
            "total": len(stations),
            "active": sum(1 for s in stations if s.status == StationStatus.ACTIVE),
            "maintenance": sum(1 for s in stations if s.status == StationStatus.MAINTENANCE),
            "offline": sum(1 for s in stations if s.status == StationStatus.OFFLINE),
        },
        "rack_summary": {
            "total_slots": total_slots,
            "available_slots": slot_counts[SlotStatus.AVAILABLE],
            "charging_slots": slot_counts[SlotStatus.CHARGING],
            "reserved_slots": slot_counts[SlotStatus.RESERVED],
            "empty_slots": slot_counts[SlotStatus.EMPTY],
            "fault_slots": slot_counts[SlotStatus.FAULT],
            "utilization_pct": utilization_pct,
            "total_power_kw": total_power_kw,
        },
        "queue_summary": {
            "pending_count": pending_count,
            "confirmed_count": confirmed_count,
            "checked_in_count": checked_in_count,
            "today_swaps_count": len(today_swaps),
            "total_swaps_count": len(all_swaps),
            "avg_swap_duration_sec": avg_duration,
        },
        "battery_summary": {
            "total_batteries": len(batteries),
            "available": bat_counts[BatteryStatus.AVAILABLE],
            "charging": bat_counts[BatteryStatus.CHARGING],
            "in_use": bat_counts[BatteryStatus.IN_USE],
            "faulty": bat_counts[BatteryStatus.FAULTY],
            "retired": bat_counts[BatteryStatus.RETIRED],
            "avg_soh": avg_soh,
        },
        "alerts_summary": {
            "open_alerts": len(open_alerts_list),
            "critical_alerts": critical_alerts,
            "warning_alerts": warning_alerts,
        },
        "revenue_summary": {
            "total_revenue_inr": total_revenue_inr,
            "today_revenue_inr": today_revenue_inr,
            "active_subscriptions_count": active_subs_count,
        },
        "daily_swaps": daily_buckets,
    }


@router.get("/stations")
def list_operator_stations(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_operator),
):
    """List stations accessible to the authenticated operator with live inventory metrics."""
    locked_sid = _scoped_station_id(current_user, None)
    q = db.query(Station)
    if locked_sid is not None:
        q = q.filter(Station.id == locked_sid)
    stations = q.order_by(Station.id.asc()).all()
    output = []
    for s in stations:
        metrics = _station_metrics(db, s)
        output.append({
            "id": s.id,
            "name": s.name,
            "address": s.address,
            "city": s.city,
            "state": s.state,
            "latitude": s.latitude,
            "longitude": s.longitude,
            "status": s.status.value,
            "total_slots": s.total_slots,
            "supported_battery_types": [t.strip() for t in s.supported_battery_types.split(",") if t.strip()],
            **metrics,
            "updated_at": s.updated_at,
        })
    return output


@router.patch("/stations/{station_id}/status")
def update_station_status(
    station_id: int,
    body: StationStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_operator),
):
    """Toggle a station between ACTIVE, MAINTENANCE, and OFFLINE."""
    _scoped_station_id(current_user, station_id)
    station = db.get(Station, station_id)
    if not station:
        raise HTTPException(status_code=404, detail="Station not found")
    station.status = body.status
    db.commit()
    db.refresh(station)

    emit_event(
        event_type="station.status.changed",
        data={"station_id": station.id, "status": station.status.value},
        channel=f"station:{station.id}",
    )
    return {"station_id": station.id, "name": station.name, "status": station.status.value}


@router.get("/stations/{station_id}/rack")
def get_station_rack(
    station_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_operator),
):
    """Detailed hardware slot matrix with live battery telemetry & active charging ETA."""
    _scoped_station_id(current_user, station_id)
    station = db.get(Station, station_id)
    if not station:
        raise HTTPException(status_code=404, detail="Station not found")

    slots = (
        db.query(StationSlot)
        .filter(StationSlot.station_id == station_id)
        .order_by(StationSlot.slot_number.asc())
        .all()
    )
    battery_ids = [s.battery_id for s in slots if s.battery_id]
    telem_map = _latest_telemetry_map(db, battery_ids)
    alert_map = _open_alert_counts_map(db, battery_ids)

    open_sessions = (
        db.query(ChargingSession)
        .filter(ChargingSession.station_id == station_id, ChargingSession.is_completed == False)
        .all()
    )
    session_by_bat = {cs.battery_id: cs for cs in open_sessions}

    slot_items = []
    for sl in slots:
        bat = sl.battery
        telem = telem_map.get(bat.id) if bat else None
        cs = session_by_bat.get(bat.id) if bat else None

        eta_minutes = None
        if bat and bat.status == BatteryStatus.CHARGING and bat.soc < 95.0:
            # Estimate ~1.1% per 10s simulator tick -> ~6.6% per minute (real-world fast swap rack ~1.5%/min)
            eta_minutes = max(1, round((95.0 - bat.soc) / 1.8))

        slot_items.append({
            "id": sl.id,
            "slot_number": sl.slot_number,
            "status": sl.status.value,
            "last_updated": sl.last_updated,
            "battery": {
                "id": bat.id,
                "battery_uid": bat.battery_uid,
                "manufacturer": bat.manufacturer,
                "model_name": bat.model_name,
                "battery_type": bat.battery_type,
                "capacity_kwh": bat.capacity_kwh,
                "nominal_voltage": bat.nominal_voltage,
                "soc": bat.soc,
                "soh": bat.soh,
                "charge_cycles": bat.charge_cycles,
                "status": bat.status.value,
                "open_alerts": alert_map.get(bat.id, 0),
                "eta_minutes": eta_minutes,
                "telemetry": {
                    "voltage": telem.voltage,
                    "current": telem.current,
                    "temperature": telem.temperature,
                    "power_kw": telem.power_kw,
                    "is_charging": telem.is_charging,
                    "recorded_at": telem.recorded_at,
                } if telem else None,
                "charging_session": {
                    "id": cs.id,
                    "started_at": cs.started_at,
                    "soc_start": cs.soc_start,
                } if cs else None,
            } if bat else None,
        })

    metrics = _station_metrics(db, station)
    return {
        "station": {
            "id": station.id,
            "name": station.name,
            "address": station.address,
            "city": station.city,
            "state": station.state,
            "status": station.status.value,
            "total_slots": station.total_slots,
            "supported_battery_types": [t.strip() for t in station.supported_battery_types.split(",") if t.strip()],
            **metrics,
        },
        "slots": slot_items,
    }


@router.post("/stations/{station_id}/slots/{slot_id}/action")
def perform_slot_action(
    station_id: int,
    slot_id: int,
    body: SlotActionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_operator),
):
    """Execute hardware rack bay operations: dock, eject, start charging, mark ready, isolate/clear fault."""
    _scoped_station_id(current_user, station_id)
    slot = (
        db.query(StationSlot)
        .filter(StationSlot.id == slot_id, StationSlot.station_id == station_id)
        .first()
    )
    if not slot:
        raise HTTPException(status_code=404, detail="Station slot not found")

    now = _utc_now()
    bat = slot.battery

    if body.action == "DOCK_BATTERY":
        if slot.status != SlotStatus.EMPTY or slot.battery_id is not None:
            raise HTTPException(status_code=400, detail=f"Slot #{slot.slot_number} is already occupied")
        if not body.battery_uid or not body.battery_uid.strip():
            raise HTTPException(status_code=400, detail="battery_uid is required to dock a battery")
        target_bat = db.query(Battery).filter(Battery.battery_uid == body.battery_uid.strip()).first()
        if not target_bat:
            raise HTTPException(status_code=404, detail=f"Battery '{body.battery_uid}' not found")
        if not target_bat.is_active or target_bat.status == BatteryStatus.RETIRED:
            raise HTTPException(status_code=400, detail="Cannot dock a retired battery pack")
        if target_bat.current_slot:
            raise HTTPException(
                status_code=400,
                detail=f"Battery {target_bat.battery_uid} is currently docked in Station #{target_bat.current_slot.station_id} Slot #{target_bat.current_slot.slot_number}",
            )

        slot.battery_id = target_bat.id
        if target_bat.status == BatteryStatus.FAULTY:
            slot.status = SlotStatus.FAULT
        elif target_bat.soc >= 95.0:
            target_bat.status = BatteryStatus.AVAILABLE
            slot.status = SlotStatus.AVAILABLE
        else:
            target_bat.status = BatteryStatus.CHARGING
            slot.status = SlotStatus.CHARGING
            _open_charging_session(db, target_bat, slot, now)

    elif body.action == "EJECT_BATTERY":
        if not bat:
            raise HTTPException(status_code=400, detail=f"Slot #{slot.slot_number} is already empty")
        _close_open_charging_session(db, bat, now)
        if bat.status in (BatteryStatus.AVAILABLE, BatteryStatus.CHARGING, BatteryStatus.RESERVED):
            bat.status = BatteryStatus.IN_USE
        slot.battery_id = None
        slot.status = SlotStatus.EMPTY

    elif body.action == "START_CHARGING":
        if not bat:
            raise HTTPException(status_code=400, detail="No battery in this slot to charge")
        if bat.status == BatteryStatus.FAULTY:
            raise HTTPException(status_code=400, detail="Resolve active safety faults before charging")
        bat.status = BatteryStatus.CHARGING
        slot.status = SlotStatus.CHARGING
        _open_charging_session(db, bat, slot, now)

    elif body.action == "MARK_AVAILABLE":
        if not bat:
            raise HTTPException(status_code=400, detail="No battery in this slot")
        open_critical = (
            db.query(SafetyAlert.id)
            .filter(
                SafetyAlert.battery_id == bat.id,
                SafetyAlert.is_resolved == False,
                SafetyAlert.severity == AlertSeverity.CRITICAL,
            )
            .first()
        )
        if open_critical or bat.status == BatteryStatus.FAULTY:
            raise HTTPException(status_code=400, detail="Cannot mark FAULTY battery ready; clear safety alerts first")
        if bat.soc < 80.0:
            raise HTTPException(status_code=400, detail=f"Battery SOC ({bat.soc}%) must be at least 80% before marking ready")
        _close_open_charging_session(db, bat, now)
        bat.status = BatteryStatus.AVAILABLE
        slot.status = SlotStatus.AVAILABLE

    elif body.action == "MARK_FAULT":
        if bat:
            _close_open_charging_session(db, bat, now)
            bat.status = BatteryStatus.FAULTY
            db.add(
                SafetyAlert(
                    battery_id=bat.id,
                    alert_type=AlertType.CHARGING_FAULT,
                    severity=AlertSeverity.WARNING,
                    message=body.reason or f"Operator isolated Slot #{slot.slot_number} for inspection",
                    is_resolved=False,
                )
            )
        slot.status = SlotStatus.FAULT

    elif body.action == "CLEAR_FAULT":
        if bat:
            alerts = db.query(SafetyAlert).filter(SafetyAlert.battery_id == bat.id, SafetyAlert.is_resolved == False).all()
            for a in alerts:
                a.is_resolved = True
                a.resolved_at = now
            if bat.soh < SOH_WARNING:
                bat.status = BatteryStatus.RETIRED
                slot.status = SlotStatus.FAULT
            elif bat.soc >= 95.0:
                bat.status = BatteryStatus.AVAILABLE
                slot.status = SlotStatus.AVAILABLE
            else:
                bat.status = BatteryStatus.CHARGING
                slot.status = SlotStatus.CHARGING
                _open_charging_session(db, bat, slot, now)
        else:
            slot.status = SlotStatus.EMPTY

    db.commit()
    emit_event(
        event_type="station.availability.changed",
        data={
            "station_id": station_id,
            "slot_number": slot.slot_number,
            "slot_status": slot.status.value,
        },
        channel=f"station:{station_id}",
    )
    return {"slot_id": slot.id, "slot_number": slot.slot_number, "status": slot.status.value}


# ── Endpoints: Reservation Queue & Swap Desk ──────────────────────────────────

@router.get("/reservations")
def list_operator_reservations(
    station_id: int | None = None,
    status_filter: ReservationStatus | None = Query(None, alias="status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_operator),
):
    """List customer reservations across stations with vehicle and installed battery info."""
    station_id = _scoped_station_id(current_user, station_id)
    now = _utc_now()
    # Auto-expire lapsed reservations on read
    db.query(Reservation).filter(
        Reservation.status.in_([ReservationStatus.PENDING, ReservationStatus.CONFIRMED]),
        Reservation.expires_at <= now,
    ).update({"status": ReservationStatus.EXPIRED}, synchronize_session=False)
    db.commit()

    query = db.query(Reservation)
    if station_id is not None:
        query = query.filter(Reservation.station_id == station_id)
    if status_filter is not None:
        query = query.filter(Reservation.status == status_filter)

    reservations = query.order_by(Reservation.scheduled_time.desc(), Reservation.id.desc()).limit(100).all()

    results = []
    for r in reservations:
        cust = r.customer
        veh = r.vehicle
        st = r.station
        cur_bat = _customer_current_battery(db, r.customer_id)
        tx = r.transaction
        results.append({
            "id": r.id,
            "status": r.status.value,
            "scheduled_time": r.scheduled_time,
            "expires_at": r.expires_at,
            "price_amount": r.price_amount,
            "currency": r.currency,
            "notes": r.notes,
            "created_at": r.created_at,
            "station_id": r.station_id,
            "station_name": st.name if st else None,
            "station_city": st.city if st else None,
            "customer": {
                "id": cust.id,
                "full_name": cust.full_name,
                "email": cust.email,
                "phone": cust.phone,
            } if cust else None,
            "vehicle": {
                "id": veh.id,
                "make": veh.make,
                "model": veh.model,
                "year": veh.year,
                "license_plate": veh.license_plate,
                "battery_type": veh.battery_type,
            } if veh else None,
            "customer_current_battery": {
                "id": cur_bat.id,
                "battery_uid": cur_bat.battery_uid,
                "soc": cur_bat.soc,
                "soh": cur_bat.soh,
            } if cur_bat else None,
            "payment_status": (
                "SUBSCRIPTION" if r.price_amount == 0.0
                else (tx.status.value if tx else "PENDING_PAYMENT")
            ),
        })
    return results


@router.post("/reservations", status_code=status.HTTP_201_CREATED)
def create_operator_reservation(
    body: OperatorReservationCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_operator),
):
    """Create a scheduled battery swap/charge booking for a customer from the Operator Console."""
    _scoped_station_id(current_user, body.station_id)
    customer = db.get(User, body.customer_id)
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")

    vehicle = db.query(Vehicle).filter(
        Vehicle.id == body.vehicle_id,
        Vehicle.owner_id == customer.id,
    ).first()
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found for this customer")

    existing_active = db.query(Reservation).filter(
        Reservation.customer_id == customer.id,
        Reservation.vehicle_id == vehicle.id,
        Reservation.status.in_([ReservationStatus.PENDING, ReservationStatus.CONFIRMED, ReservationStatus.CHECKED_IN]),
    ).first()
    if existing_active:
        raise HTTPException(
            status_code=400,
            detail=f"This vehicle already has active booking #{existing_active.id} ({existing_active.status.value}).",
        )

    station = db.query(Station).filter(Station.id == body.station_id).with_for_update().first()
    if not station:
        raise HTTPException(status_code=404, detail="Station not found")
    if station.status != StationStatus.ACTIVE:
        raise HTTPException(status_code=400, detail=f"Station is {station.status.value}")

    supported = [t.strip() for t in station.supported_battery_types.split(",") if t.strip()]
    if vehicle.battery_type not in supported:
        raise HTTPException(
            status_code=400,
            detail=f"Station does not support {vehicle.battery_type}. Supported: {supported}",
        )

    now = _utc_now()
    scheduled = now + timedelta(minutes=body.scheduled_offset_minutes)
    expires_at = scheduled + timedelta(hours=2)

    ready_slots = (
        db.query(func.count(StationSlot.id))
        .filter(StationSlot.station_id == station.id, StationSlot.status == SlotStatus.AVAILABLE)
        .scalar()
        or 0
    )
    overlapping = (
        db.query(func.count(Reservation.id))
        .filter(
            Reservation.station_id == station.id,
            Reservation.status.in_([ReservationStatus.PENDING, ReservationStatus.CONFIRMED, ReservationStatus.CHECKED_IN]),
            Reservation.expires_at > now,
            Reservation.scheduled_time < expires_at,
            Reservation.expires_at > scheduled,
        )
        .scalar()
        or 0
    )
    if ready_slots - overlapping <= 0:
        raise HTTPException(status_code=409, detail="No available battery slots at this station right now.")

    active_sub = (
        db.query(UserSubscription)
        .filter(UserSubscription.user_id == customer.id, UserSubscription.is_active == True)
        .first()
    )
    if active_sub and (active_sub.plan.swaps_included == 0 or active_sub.swaps_used < active_sub.plan.swaps_included):
        price_amount = 0.0
        note = f"Booked by Operator • Covered by {active_sub.plan.name}"
    else:
        discount = active_sub.plan.swap_discount_pct if active_sub else 0.0
        price_amount = round(DEFAULT_PAY_PER_SWAP_INR * (1.0 - discount / 100.0), 2)
        note = "Booked by Operator • Pay-per-use"

    if body.notes and body.notes.strip():
        note = f"{note} | {body.notes.strip()}"

    res = Reservation(
        customer_id=customer.id,
        station_id=station.id,
        vehicle_id=vehicle.id,
        status=ReservationStatus.CONFIRMED,
        scheduled_time=scheduled,
        expires_at=expires_at,
        price_amount=price_amount,
        currency="INR",
        notes=note,
    )
    db.add(res)
    db.commit()
    db.refresh(res)

    emit_event(
        event_type="reservation.created",
        data={
            "reservation_id": res.id,
            "station_id": res.station_id,
            "customer_id": customer.id,
            "customer_name": customer.full_name,
        },
        channel=f"station:{res.station_id}",
    )
    emit_event(
        event_type="reservation.created",
        data={"reservation_id": res.id, "station_id": res.station_id},
        channel=f"user:{customer.id}",
    )
    return {
        "id": res.id,
        "station_id": res.station_id,
        "station_name": station.name,
        "customer_name": customer.full_name,
        "status": res.status.value,
        "scheduled_time": res.scheduled_time,
        "price_amount": res.price_amount,
    }


@router.post("/reservations/{reservation_id}/check-in")
def check_in_reservation(
    reservation_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_operator),
):
    """Mark an arriving EV customer as CHECKED_IN at the station bay."""
    r = db.get(Reservation, reservation_id)
    if not r:
        raise HTTPException(status_code=404, detail="Reservation not found")

    now = _utc_now()
    expires_at = _as_utc(r.expires_at)
    if expires_at and expires_at <= now and r.status in (ReservationStatus.PENDING, ReservationStatus.CONFIRMED):
        r.status = ReservationStatus.EXPIRED
        db.commit()
        raise HTTPException(status_code=400, detail="Reservation has expired")

    if r.status not in (ReservationStatus.PENDING, ReservationStatus.CONFIRMED):
        raise HTTPException(status_code=400, detail=f"Cannot check in reservation with status '{r.status.value}'")

    r.status = ReservationStatus.CHECKED_IN
    db.commit()
    db.refresh(r)

    emit_event(
        event_type="reservation.checked_in",
        data={"reservation_id": r.id, "station_id": r.station_id, "status": "CHECKED_IN"},
        channel=f"user:{r.customer_id}",
    )
    return {"reservation_id": r.id, "status": r.status.value}


@router.post("/reservations/{reservation_id}/complete-swap")
def complete_reservation_swap(
    reservation_id: int,
    body: CompleteSwapRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_operator),
):
    """Execute physical battery exchange for a CONFIRMED or CHECKED_IN reservation."""
    r = db.get(Reservation, reservation_id)
    if not r:
        raise HTTPException(status_code=404, detail="Reservation not found")
    if r.status not in (ReservationStatus.CONFIRMED, ReservationStatus.CHECKED_IN):
        raise HTTPException(
            status_code=400,
            detail=f"Reservation must be CONFIRMED or CHECKED_IN to swap (current: {r.status.value})",
        )

    station = db.query(Station).filter(Station.id == r.station_id).with_for_update().first()
    if not station:
        raise HTTPException(status_code=404, detail="Station not found")

    return _perform_physical_swap(
        db,
        station=station,
        customer=r.customer,
        vehicle=r.vehicle,
        outgoing_slot_id=body.outgoing_slot_id,
        returned_battery_uid=body.returned_battery_uid,
        returned_battery_soc=body.returned_battery_soc,
        return_slot_id=body.return_slot_id,
        reservation=r,
        price_amount=r.price_amount,
    )


@router.post("/reservations/{reservation_id}/cancel")
def operator_cancel_reservation(
    reservation_id: int,
    body: CancelReservationRequest | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(require_operator),
):
    """Cancel a pending/confirmed/checked-in reservation from the operator desk."""
    r = db.get(Reservation, reservation_id)
    if not r:
        raise HTTPException(status_code=404, detail="Reservation not found")
    if r.status not in (ReservationStatus.PENDING, ReservationStatus.CONFIRMED, ReservationStatus.CHECKED_IN):
        raise HTTPException(status_code=400, detail=f"Cannot cancel reservation in '{r.status.value}' state")

    r.status = ReservationStatus.CANCELLED
    if body and body.reason:
        r.notes = f"{r.notes + ' | ' if r.notes else ''}Operator cancelled: {body.reason.strip()}"
    db.commit()

    emit_event(
        event_type="reservation.cancelled",
        data={"reservation_id": r.id, "station_id": r.station_id},
        channel=f"user:{r.customer_id}",
    )
    return {"reservation_id": r.id, "status": r.status.value}


@router.post("/walk-in-swap", status_code=status.HTTP_201_CREATED)
def walk_in_swap(
    body: WalkInSwapRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_operator),
):
    """Process an immediate walk-in EV swap without a prior mobile reservation."""
    _scoped_station_id(current_user, body.station_id)
    station = db.query(Station).filter(Station.id == body.station_id).with_for_update().first()
    if not station:
        raise HTTPException(status_code=404, detail="Station not found")
    if station.status != StationStatus.ACTIVE:
        raise HTTPException(status_code=400, detail=f"Station is {station.status.value}")

    customer = db.get(User, body.customer_id)
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")

    vehicle = db.query(Vehicle).filter(Vehicle.id == body.vehicle_id, Vehicle.owner_id == customer.id).first()
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found for this customer")

    active_sub = (
        db.query(UserSubscription)
        .filter(UserSubscription.user_id == customer.id, UserSubscription.is_active == True)
        .first()
    )
    if active_sub and (active_sub.plan.swaps_included == 0 or active_sub.swaps_used < active_sub.plan.swaps_included):
        price_amount = 0.0
        note = f"Walk-in swap covered by {active_sub.plan.name}"
    else:
        discount = active_sub.plan.swap_discount_pct if active_sub else 0.0
        price_amount = round(DEFAULT_PAY_PER_SWAP_INR * (1.0 - discount / 100.0), 2)
        note = "Walk-in pay-per-swap"

    now = _utc_now()
    tx = None
    if price_amount > 0:
        tx = Transaction(
            user_id=customer.id,
            transaction_type=TransactionType.SWAP,
            status=TransactionStatus.SUCCESS,
            amount_inr=price_amount,
            description=f"Walk-in swap at {station.name} ({vehicle.license_plate})",
            gateway_reference=f"OP-WALKIN-{uuid.uuid4().hex[:10].upper()}",
        )
        db.add(tx)
        db.flush()

    res = Reservation(
        customer_id=customer.id,
        station_id=station.id,
        vehicle_id=vehicle.id,
        status=ReservationStatus.CHECKED_IN,
        scheduled_time=now,
        expires_at=now + timedelta(hours=1),
        price_amount=price_amount,
        currency="INR",
        transaction_id=tx.id if tx else None,
        notes=note,
    )
    db.add(res)
    db.flush()

    return _perform_physical_swap(
        db,
        station=station,
        customer=customer,
        vehicle=vehicle,
        outgoing_slot_id=body.outgoing_slot_id,
        returned_battery_uid=body.returned_battery_uid,
        returned_battery_soc=body.returned_battery_soc,
        return_slot_id=None,
        reservation=res,
        price_amount=price_amount,
    )


# ── Endpoints: Battery Fleet & Passport ───────────────────────────────────────

@router.get("/batteries")
def list_operator_batteries(
    status_filter: BatteryStatus | None = Query(None, alias="status"),
    station_id: int | None = None,
    search: str | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_operator),
):
    """List all battery packs across racks and customer vehicles with latest BMS readings."""
    station_id = _scoped_station_id(current_user, station_id)
    query = db.query(Battery)
    if status_filter is not None:
        query = query.filter(Battery.status == status_filter)
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                Battery.battery_uid.ilike(term),
                Battery.model_name.ilike(term),
                Battery.battery_type.ilike(term),
            )
        )

    batteries = query.order_by(Battery.id.asc()).all()
    if station_id is not None:
        batteries = [b for b in batteries if b.current_slot and b.current_slot.station_id == station_id]

    bat_ids = [b.id for b in batteries]
    telem_map = _latest_telemetry_map(db, bat_ids)
    alert_map = _open_alert_counts_map(db, bat_ids)

    items = []
    for b in batteries:
        slot = b.current_slot
        telem = telem_map.get(b.id)
        items.append({
            "id": b.id,
            "battery_uid": b.battery_uid,
            "manufacturer": b.manufacturer,
            "model_name": b.model_name,
            "battery_type": b.battery_type,
            "capacity_kwh": b.capacity_kwh,
            "nominal_voltage": b.nominal_voltage,
            "soc": b.soc,
            "soh": b.soh,
            "charge_cycles": b.charge_cycles,
            "status": b.status.value,
            "is_active": b.is_active,
            "open_alerts": alert_map.get(b.id, 0),
            "location": {
                "type": "STATION_SLOT",
                "station_id": slot.station_id,
                "station_name": slot.station.name if slot.station else None,
                "slot_id": slot.id,
                "slot_number": slot.slot_number,
                "slot_status": slot.status.value,
            } if slot else {"type": "VEHICLE_OR_TRANSIT"},
            "latest_telemetry": {
                "voltage": telem.voltage,
                "current": telem.current,
                "temperature": telem.temperature,
                "power_kw": telem.power_kw,
                "is_charging": telem.is_charging,
                "recorded_at": telem.recorded_at,
            } if telem else None,
            "updated_at": b.updated_at,
        })
    return items


@router.post("/batteries", status_code=status.HTTP_201_CREATED)
def commission_battery(
    body: BatteryCreateRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_operator),
):
    """Commission a new battery pack into inventory and optionally dock into an empty rack slot."""
    uid = body.battery_uid.strip().upper()
    if db.query(Battery).filter(Battery.battery_uid == uid).first():
        raise HTTPException(status_code=400, detail=f"Battery UID '{uid}' already exists")

    now = _utc_now()
    bat_status = BatteryStatus.AVAILABLE if body.soc >= 95.0 else BatteryStatus.CHARGING
    if body.slot_id is None and body.station_id is None:
        bat_status = BatteryStatus.AVAILABLE

    bat = Battery(
        battery_uid=uid,
        qr_code=f"BAAS:BATTERY:{uid}:v1",
        manufacturer=body.manufacturer.strip(),
        model_name=body.model_name.strip(),
        battery_type=body.battery_type.strip(),
        capacity_kwh=body.capacity_kwh,
        nominal_voltage=body.nominal_voltage,
        manufacture_date=now,
        warranty_expiry=now + timedelta(days=365 * 3),
        soh=body.soh,
        soc=body.soc,
        charge_cycles=0,
        status=bat_status,
        is_active=True,
    )
    db.add(bat)
    db.flush()

    target_slot = None
    if body.slot_id is not None:
        target_slot = db.get(StationSlot, body.slot_id)
        if not target_slot or target_slot.status != SlotStatus.EMPTY:
            raise HTTPException(status_code=400, detail="Requested slot is not available or not EMPTY")
    elif body.station_id is not None:
        target_slot = (
            db.query(StationSlot)
            .filter(StationSlot.station_id == body.station_id, StationSlot.status == SlotStatus.EMPTY)
            .order_by(StationSlot.slot_number.asc())
            .first()
        )
        if not target_slot:
            raise HTTPException(status_code=400, detail="No EMPTY slot available at the selected station")

    if target_slot:
        target_slot.battery_id = bat.id
        target_slot.status = SlotStatus.AVAILABLE if bat.soc >= 95.0 else SlotStatus.CHARGING
        bat.status = BatteryStatus.AVAILABLE if bat.soc >= 95.0 else BatteryStatus.CHARGING
        if bat.status == BatteryStatus.CHARGING:
            _open_charging_session(db, bat, target_slot, now)

    db.commit()
    db.refresh(bat)
    return {"id": bat.id, "battery_uid": bat.battery_uid, "status": bat.status.value}


@router.get("/batteries/{battery_id}/detail")
def get_operator_battery_detail(
    battery_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_operator),
):
    """Full Battery Passport + Telemetry Time-Series + Safety Alerts + Swap Audit Trail."""
    bat = db.get(Battery, battery_id)
    if not bat:
        raise HTTPException(status_code=404, detail="Battery not found")

    telemetry = (
        db.query(BatteryTelemetry)
        .filter(BatteryTelemetry.battery_id == bat.id)
        .order_by(BatteryTelemetry.recorded_at.desc())
        .limit(40)
        .all()
    )
    alerts = (
        db.query(SafetyAlert)
        .filter(SafetyAlert.battery_id == bat.id)
        .order_by(SafetyAlert.created_at.desc())
        .limit(20)
        .all()
    )
    swaps = (
        db.query(SwapHistory)
        .filter((SwapHistory.battery_given_id == bat.id) | (SwapHistory.battery_returned_id == bat.id))
        .order_by(SwapHistory.created_at.desc())
        .limit(15)
        .all()
    )

    slot = bat.current_slot
    return {
        "passport": {
            "id": bat.id,
            "battery_uid": bat.battery_uid,
            "qr_code": bat.qr_code,
            "manufacturer": bat.manufacturer,
            "model_name": bat.model_name,
            "battery_type": bat.battery_type,
            "capacity_kwh": bat.capacity_kwh,
            "nominal_voltage": bat.nominal_voltage,
            "manufacture_date": bat.manufacture_date,
            "warranty_expiry": bat.warranty_expiry,
            "soc": bat.soc,
            "soh": bat.soh,
            "charge_cycles": bat.charge_cycles,
            "status": bat.status.value,
            "is_active": bat.is_active,
            "station_name": slot.station.name if slot and slot.station else None,
            "slot_number": slot.slot_number if slot else None,
        },
        "telemetry": [
            {
                "id": t.id,
                "recorded_at": t.recorded_at,
                "soc": t.soc,
                "soh": t.soh,
                "voltage": t.voltage,
                "current": t.current,
                "temperature": t.temperature,
                "power_kw": t.power_kw,
                "is_charging": t.is_charging,
            }
            for t in reversed(telemetry)
        ],
        "alerts": [
            {
                "id": a.id,
                "alert_type": a.alert_type.value,
                "severity": a.severity.value,
                "message": a.message,
                "triggered_value": a.triggered_value,
                "threshold_value": a.threshold_value,
                "is_resolved": a.is_resolved,
                "created_at": a.created_at,
                "resolved_at": a.resolved_at,
            }
            for a in alerts
        ],
        "swaps": [
            {
                "id": s.id,
                "station_name": s.station.name if s.station else None,
                "direction": "GIVEN" if s.battery_given_id == bat.id else "RETURNED",
                "duration_seconds": s.duration_seconds,
                "created_at": s.created_at,
            }
            for s in swaps
        ],
    }


@router.patch("/batteries/{battery_id}/status")
def update_battery_status(
    battery_id: int,
    body: BatteryStatusUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_operator),
):
    """Retire or change lifecycle state of a battery pack."""
    bat = db.get(Battery, battery_id)
    if not bat:
        raise HTTPException(status_code=404, detail="Battery not found")
    if body.status == BatteryStatus.RETIRED:
        bat.is_active = False
        if bat.current_slot:
            bat.current_slot.status = SlotStatus.FAULT
    else:
        bat.is_active = True
    bat.status = body.status
    db.commit()
    return {"battery_id": bat.id, "battery_uid": bat.battery_uid, "status": bat.status.value}


# ── Endpoints: Safety Alerts & Simulator Control ──────────────────────────────

@router.get("/alerts")
def list_operator_alerts(
    active_only: bool = False,
    station_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_operator),
):
    """List safety alerts across the station network."""
    station_id = _scoped_station_id(current_user, station_id)
    query = db.query(SafetyAlert)
    if active_only:
        query = query.filter(SafetyAlert.is_resolved == False)
    alerts = query.order_by(SafetyAlert.is_resolved.asc(), SafetyAlert.created_at.desc()).limit(100).all()

    items = []
    for a in alerts:
        bat = a.battery
        slot = bat.current_slot if bat else None
        if station_id is not None and (not slot or slot.station_id != station_id):
            continue
        items.append({
            "id": a.id,
            "battery_id": a.battery_id,
            "battery_uid": bat.battery_uid if bat else None,
            "battery_status": bat.status.value if bat else None,
            "station_id": slot.station_id if slot else None,
            "station_name": slot.station.name if slot and slot.station else None,
            "slot_number": slot.slot_number if slot else None,
            "alert_type": a.alert_type.value,
            "severity": a.severity.value,
            "message": a.message,
            "triggered_value": a.triggered_value,
            "threshold_value": a.threshold_value,
            "is_resolved": a.is_resolved,
            "created_at": a.created_at,
            "resolved_at": a.resolved_at,
        })
    return items


@router.post("/alerts/{alert_id}/resolve")
def resolve_safety_alert(
    alert_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_operator),
):
    """Resolve a safety alert and recover the battery/slot if safe (SOH >= 70%)."""
    alert = db.get(SafetyAlert, alert_id)
    if not alert:
        raise HTTPException(status_code=404, detail="Safety alert not found")

    now = _utc_now()
    alert.is_resolved = True
    alert.resolved_at = now

    bat = alert.battery
    restored_status = None
    if bat:
        remaining_critical = (
            db.query(SafetyAlert.id)
            .filter(
                SafetyAlert.battery_id == bat.id,
                SafetyAlert.id != alert.id,
                SafetyAlert.is_resolved == False,
                SafetyAlert.severity == AlertSeverity.CRITICAL,
            )
            .first()
        )
        if not remaining_critical and bat.status == BatteryStatus.FAULTY:
            if bat.soh < SOH_WARNING:
                bat.status = BatteryStatus.RETIRED
                bat.is_active = False
                if bat.current_slot:
                    bat.current_slot.status = SlotStatus.FAULT
            elif not bat.current_slot:
                bat.status = BatteryStatus.IN_USE
            elif bat.soc >= 95.0:
                bat.status = BatteryStatus.AVAILABLE
                bat.current_slot.status = SlotStatus.AVAILABLE
            else:
                bat.status = BatteryStatus.CHARGING
                bat.current_slot.status = SlotStatus.CHARGING
                _open_charging_session(db, bat, bat.current_slot, now)
            restored_status = bat.status.value

    db.commit()
    if bat and bat.current_slot:
        emit_event(
            event_type="station.availability.changed",
            data={
                "station_id": bat.current_slot.station_id,
                "slot_number": bat.current_slot.slot_number,
                "slot_status": bat.current_slot.status.value,
            },
            channel=f"station:{bat.current_slot.station_id}",
        )
    return {"alert_id": alert.id, "is_resolved": True, "restored_battery_status": restored_status}


@router.post("/simulator/tick")
def trigger_simulator_tick(
    db: Session = Depends(get_db),
    _: User = Depends(require_operator),
):
    """Run one virtual BMS telemetry tick across all active batteries."""
    count = tick_all_batteries(db)
    return {"updated_batteries": count, "timestamp": _utc_now().isoformat()}


@router.post("/simulator/inject-fault")
def operator_inject_fault(
    body: FaultInjectRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_operator),
):
    """Inject a Layer-5 BMS threshold anomaly for live safety diagnostics testing."""
    bat = db.query(Battery).filter(Battery.battery_uid == body.battery_uid.strip()).first()
    if not bat:
        raise HTTPException(status_code=404, detail=f"Battery '{body.battery_uid}' not found")

    now = _utc_now()
    defaults = {
        "OVER_TEMPERATURE": {"temperature": 68.5, "voltage": bat.nominal_voltage, "current": 25.0, "new_soc": bat.soc},
        "OVER_VOLTAGE": {"temperature": 32.0, "voltage": 56.4, "current": 22.0, "new_soc": 100.0},
        "UNDER_VOLTAGE": {"temperature": 29.0, "voltage": 37.5, "current": -5.0, "new_soc": 5.0},
        "OVER_CURRENT": {"temperature": 42.0, "voltage": bat.nominal_voltage, "current": 44.0, "new_soc": bat.soc},
    }
    telem = {**defaults[body.fault_type], "new_soh": bat.soh}
    if body.value is not None:
        if body.fault_type == "OVER_TEMPERATURE":
            telem["temperature"] = body.value
        elif body.fault_type in ("OVER_VOLTAGE", "UNDER_VOLTAGE"):
            telem["voltage"] = body.value
        elif body.fault_type == "OVER_CURRENT":
            telem["current"] = body.value

    db.add(
        BatteryTelemetry(
            battery_id=bat.id,
            recorded_at=now,
            soc=telem["new_soc"],
            soh=telem["new_soh"],
            voltage=telem["voltage"],
            current=telem["current"],
            temperature=telem["temperature"],
            power_kw=round(abs(telem["voltage"] * telem["current"]) / 1000.0, 3),
            is_charging=False,
        )
    )
    faulty = check_safety(bat, telem, db)
    if faulty:
        bat.status = BatteryStatus.FAULTY
        if bat.current_slot:
            bat.current_slot.status = SlotStatus.FAULT
    db.commit()

    return {"battery_uid": bat.battery_uid, "fault_type": body.fault_type, "faulty": faulty}


# ── Endpoints: Swaps, Charging Sessions, Transactions, Customers ──────────────

@router.get("/swaps")
def list_operator_swaps(
    station_id: int | None = None,
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_operator),
):
    """Audit trail of completed battery swaps."""
    station_id = _scoped_station_id(current_user, station_id)
    query = db.query(SwapHistory)
    if station_id is not None:
        query = query.filter(SwapHistory.station_id == station_id)
    swaps = query.order_by(SwapHistory.created_at.desc()).limit(limit).all()

    return [
        {
            "id": s.id,
            "reservation_id": s.reservation_id,
            "station_id": s.station_id,
            "station_name": s.station.name if s.station else None,
            "customer_name": s.customer.full_name if s.customer else None,
            "customer_email": s.customer.email if s.customer else None,
            "battery_given_uid": s.battery_given.battery_uid if s.battery_given else None,
            "battery_returned_uid": s.battery_returned.battery_uid if s.battery_returned else None,
            "battery_given_soc": s.battery_given_soc,
            "battery_returned_soc": s.battery_returned_soc,
            "duration_seconds": s.duration_seconds,
            "amount_charged": s.amount_charged,
            "currency": s.currency,
            "swap_completed_at": s.swap_completed_at or s.created_at,
        }
        for s in swaps
    ]


@router.get("/charging-sessions")
def list_charging_sessions(
    station_id: int | None = None,
    active_only: bool = False,
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_operator),
):
    """Active and historical rack charging sessions."""
    station_id = _scoped_station_id(current_user, station_id)
    query = db.query(ChargingSession)
    if station_id is not None:
        query = query.filter(ChargingSession.station_id == station_id)
    if active_only:
        query = query.filter(ChargingSession.is_completed == False)
    sessions = query.order_by(ChargingSession.is_completed.asc(), ChargingSession.started_at.desc()).limit(limit).all()

    station_map = {s.id: s.name for s in db.query(Station).all()}
    slot_map = {sl.id: sl.slot_number for sl in db.query(StationSlot).all()}

    return [
        {
            "id": cs.id,
            "battery_id": cs.battery_id,
            "battery_uid": cs.battery.battery_uid if cs.battery else None,
            "current_soc": cs.battery.soc if cs.battery else None,
            "station_id": cs.station_id,
            "station_name": station_map.get(cs.station_id),
            "slot_number": slot_map.get(cs.slot_id),
            "started_at": cs.started_at,
            "completed_at": cs.completed_at,
            "soc_start": cs.soc_start,
            "soc_end": cs.soc_end,
            "energy_delivered_kwh": cs.energy_delivered_kwh,
            "is_completed": cs.is_completed,
        }
        for cs in sessions
    ]


@router.get("/transactions")
def list_operator_transactions(
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(require_operator),
):
    """Financial ledger of subscriptions and pay-per-swap payments."""
    txs = db.query(Transaction).order_by(Transaction.created_at.desc()).limit(limit).all()
    return [
        {
            "id": t.id,
            "customer_name": t.user.full_name if t.user else None,
            "customer_email": t.user.email if t.user else None,
            "transaction_type": t.transaction_type.value,
            "status": t.status.value,
            "amount_inr": t.amount_inr,
            "description": t.description,
            "gateway_reference": t.gateway_reference,
            "created_at": t.created_at,
        }
        for t in txs
    ]


@router.get("/customers")
def list_customers_directory(
    search: str | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(require_operator),
):
    """Customer and registered EV directory for walk-in swap intake."""
    query = db.query(User).filter(User.role == UserRole.CUSTOMER)
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(or_(User.full_name.ilike(term), User.email.ilike(term), User.phone.ilike(term)))
    customers = query.order_by(User.full_name.asc()).limit(50).all()

    return [
        {
            "id": c.id,
            "full_name": c.full_name,
            "email": c.email,
            "phone": c.phone,
            "active_plan": c.active_subscription.plan.name if c.active_subscription else None,
            "vehicles": [
                {
                    "id": v.id,
                    "make": v.make,
                    "model": v.model,
                    "year": v.year,
                    "license_plate": v.license_plate,
                    "battery_type": v.battery_type,
                }
                for v in c.vehicles
            ],
            "current_battery": (
                {
                    "battery_uid": bat.battery_uid,
                    "soc": bat.soc,
                    "soh": bat.soh,
                }
                if (bat := _customer_current_battery(db, c.id))
                else None
            ),
        }
        for c in customers
    ]


# ── Endpoints: Emergency & Disaster Delivery Dispatch ─────────────────────────

@router.get("/service-requests")
def list_operator_service_requests(
    station_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_operator),
):
    """List emergency breakdown and disaster battery delivery requests."""
    station_id = _scoped_station_id(current_user, station_id)
    query = db.query(ServiceRequest)
    if station_id is not None:
        query = query.filter(ServiceRequest.station_id == station_id)
    rows = query.order_by(ServiceRequest.created_at.desc()).limit(50).all()

    return [
        {
            "id": r.id,
            "request_type": r.request_type.value,
            "status": r.status.value,
            "location_address": r.location_address,
            "contact_phone": r.contact_phone,
            "notes": r.notes,
            "estimated_eta_minutes": r.estimated_eta_minutes,
            "fee_inr": r.fee_inr,
            "station_id": r.station_id,
            "station_name": r.station.name if r.station else None,
            "customer_name": r.customer.full_name if r.customer else None,
            "vehicle_label": f"{r.vehicle.make} {r.vehicle.model} ({r.vehicle.license_plate})" if r.vehicle else None,
            "created_at": r.created_at,
        }
        for r in rows
    ]


@router.patch("/service-requests/{request_id}/status")
def update_operator_service_request_status(
    request_id: int,
    body: DeliveryStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_operator),
):
    """Dispatch mobile charging/battery van or mark emergency delivery completed (with atomic battery swap)."""
    req = db.get(ServiceRequest, request_id)
    if not req:
        raise HTTPException(status_code=404, detail="Service request not found")

    _scoped_station_id(current_user, req.station_id)

    if body.status == DeliveryStatus.DELIVERED:
        if req.status == DeliveryStatus.DELIVERED:
            return {"id": req.id, "status": req.status.value}

        station = db.get(Station, req.station_id) if req.station_id else (
            db.query(Station).filter(Station.status == StationStatus.ACTIVE).first()
        )
        customer = db.get(User, req.customer_id)
        vehicle = (
            db.get(Vehicle, req.vehicle_id)
            if req.vehicle_id
            else db.query(Vehicle).filter(Vehicle.owner_id == req.customer_id).first()
        )

        swap_res = None
        if station and customer and vehicle:
            swap_res = _perform_physical_swap(
                db,
                station=station,
                customer=customer,
                vehicle=vehicle,
                outgoing_slot_id=None,
                returned_battery_uid=None,
                returned_battery_soc=15.0,
                return_slot_id=None,
                reservation=None,
                price_amount=0.0,
                allow_fallback_type=True,
            )

        req.status = DeliveryStatus.DELIVERED
        db.commit()
        db.refresh(req)

        emit_event(
            event_type="delivery.status.changed",
            data={
                "request_id": req.id,
                "status": req.status.value,
                "swap_id": swap_res["swap_id"] if swap_res else None,
            },
            channel=f"user:{req.customer_id}",
        )
        return {
            "id": req.id,
            "status": req.status.value,
            "swap_id": swap_res["swap_id"] if swap_res else None,
        }

    req.status = body.status
    db.commit()
    db.refresh(req)

    emit_event(
        event_type="delivery.status.changed",
        data={"request_id": req.id, "status": req.status.value},
        channel=f"user:{req.customer_id}",
    )
    return {"id": req.id, "status": req.status.value}
