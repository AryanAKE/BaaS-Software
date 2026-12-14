"""
BaaS — Virtual BMS (Battery Management System) & Charging Simulator
Simulates realistic telemetry, CC/CV charging curves, vehicle discharge, and safety layer monitoring.
Emits real-time WebSocket events for telemetry, slot state transitions, and safety alerts.
"""
import logging
import random
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models.battery import Battery, BatteryTelemetry, BatteryStatus
from app.models.station import StationSlot, SlotStatus
from app.models.safety import SafetyAlert, AlertType, AlertSeverity
from app.core.websocket import emit_event

log = logging.getLogger("baas.simulator")

# ── Safety Thresholds (Layer 5 Architecture Reference) ─────────────────────────
TEMP_WARNING   = 45.0   # °C
TEMP_CRITICAL  = 55.0   # °C (cutoff / thermal runaway threshold)
VOLTAGE_MAX    = 54.8   # V (48V LFP upper limit)
VOLTAGE_MIN    = 40.0   # V (48V LFP cutoff limit)
CURRENT_MAX    = 35.0   # A
SOH_WARNING    = 70.0   # %


def simulate_telemetry(battery: Battery, iteration: int = 1) -> dict:
    """
    Generate realistic electrical and thermal telemetry for one battery tick:
    - CHARGING: CC/CV charging progression towards 100% SOC.
    - IN_USE: Vehicle discharge curve with negative current and operational heat.
    - AVAILABLE: Idle state in station rack slot with trickle charge.
    """
    status = battery.status
    soc = battery.soc
    v_scale = (battery.nominal_voltage or 48.0) / 48.0

    if status == BatteryStatus.CHARGING:
        # Constant Current (CC) up to ~85% SOC; Constant Voltage (CV) from 85% to 100%
        if soc < 85.0:
            charge_rate = random.uniform(0.8, 1.8)     # % per tick
            current = random.uniform(18.0, 26.0)       # High charging current
            voltage = (48.0 + (soc / 100.0) * 5.5) * v_scale
        else:
            charge_rate = random.uniform(0.3, 0.8)     # Tapered charge rate in CV phase
            current = random.uniform(4.0, 10.0)        # Tapered current
            voltage = (53.5 + random.uniform(0.1, 0.9)) * v_scale

        new_soc = min(100.0, soc + charge_rate)
        power_kw = round((voltage * current) / 1000.0, 3)
        ambient = 28.0 + random.uniform(-1.0, 1.0)
        charging_heat = (current / 26.0) * 8.5
        temp = round(ambient + charging_heat + random.uniform(-0.5, 0.5), 1)
        is_charging = True

    elif status == BatteryStatus.IN_USE:
        # Active in customer vehicle: discharge
        discharge_rate = random.uniform(0.2, 0.6)
        new_soc = max(5.0, soc - discharge_rate)
        current = -random.uniform(8.0, 22.0)           # Negative = discharging
        voltage = (42.0 + (new_soc / 100.0) * 10.0) * v_scale
        power_kw = round(abs(voltage * current) / 1000.0, 3)
        temp = round(32.0 + random.uniform(0.0, 4.0), 1)
        is_charging = False

    else:
        # AVAILABLE or idle in rack slot: maintain charge with small ambient float
        new_soc = min(100.0, max(95.0, soc + random.uniform(-0.02, 0.05)))
        current = random.uniform(0.1, 0.5) if new_soc < 99.0 else 0.0
        voltage = (52.5 + (new_soc / 100.0) * 1.8) * v_scale
        power_kw = round((voltage * current) / 1000.0, 3)
        temp = round(28.0 + random.uniform(-1.0, 1.0), 1)
        is_charging = False

    # State of health degrades imperceptibly per charge cycle
    soh_delta = random.uniform(0.0001, 0.0005) if is_charging else 0.0
    new_soh = round(max(0.0, battery.soh - soh_delta), 2)

    return {
        "new_soc": round(new_soc, 1),
        "new_soh": new_soh,
        "voltage": round(voltage, 2),
        "current": round(current, 2),
        "temperature": temp,
        "power_kw": power_kw,
        "is_charging": is_charging,
    }


def check_safety(battery: Battery, telemetry: dict, db: Session) -> bool:
    """
    Evaluate telemetry against safety thresholds.
    Creates SafetyAlert records and flags the battery as FAULTY if breached.
    """
    temp = telemetry["temperature"]
    voltage = telemetry["voltage"]
    current = abs(telemetry["current"])
    soh = telemetry["new_soh"]
    faulty = False

    def _create_alert(alert_type: AlertType, severity: AlertSeverity, message: str, triggered: float, threshold: float):
        alert = SafetyAlert(
            battery_id=battery.id,
            alert_type=alert_type,
            severity=severity,
            message=message,
            triggered_value=triggered,
            threshold_value=threshold,
            is_resolved=False,
        )
        db.add(alert)
        db.flush()

        # Emit real-time WebSocket safety alert event
        emit_event(
            event_type="safety.alert.created",
            data={
                "alert_id": alert.id,
                "battery_id": battery.id,
                "battery_uid": battery.battery_uid,
                "alert_type": alert_type.value,
                "severity": severity.value,
                "message": message,
                "triggered_value": triggered,
                "threshold_value": threshold,
                "created_at": datetime.now(timezone.utc).isoformat(),
            },
            channel="safety.alerts",
        )

    # Temperature threshold check
    if temp >= TEMP_CRITICAL:
        _create_alert(
            AlertType.OVER_TEMPERATURE, AlertSeverity.CRITICAL,
            f"CRITICAL: Battery temperature {temp}°C exceeded critical cutoff {TEMP_CRITICAL}°C",
            temp, TEMP_CRITICAL,
        )
        faulty = True
    elif temp >= TEMP_WARNING:
        _create_alert(
            AlertType.OVER_TEMPERATURE, AlertSeverity.WARNING,
            f"WARNING: Battery temperature {temp}°C approaching limit ({TEMP_WARNING}°C)",
            temp, TEMP_WARNING,
        )

    # Voltage checks scaled to pack nominal voltage (40V-54.8V for 48V packs)
    v_scale = (battery.nominal_voltage or 48.0) / 48.0
    v_max = round(VOLTAGE_MAX * v_scale, 1)
    v_min = round(VOLTAGE_MIN * v_scale, 1)
    if voltage > v_max:
        _create_alert(
            AlertType.OVER_VOLTAGE, AlertSeverity.CRITICAL,
            f"CRITICAL: Voltage {voltage}V exceeded safe maximum {v_max}V",
            voltage, v_max,
        )
        faulty = True
    elif voltage < v_min and battery.status != BatteryStatus.CHARGING:
        _create_alert(
            AlertType.UNDER_VOLTAGE, AlertSeverity.CRITICAL,
            f"CRITICAL: Voltage {voltage}V dropped below cutoff {v_min}V",
            voltage, v_min,
        )
        faulty = True

    # Current checks
    if current > CURRENT_MAX:
        _create_alert(
            AlertType.OVER_CURRENT, AlertSeverity.WARNING,
            f"WARNING: Current {current}A exceeded nominal maximum {CURRENT_MAX}A",
            current, CURRENT_MAX,
        )

    # Health evaluation
    if soh < SOH_WARNING:
        _create_alert(
            AlertType.LOW_SOH, AlertSeverity.WARNING,
            f"WARNING: Battery SOH at {soh}% — maintenance required",
            soh, SOH_WARNING,
        )

    return faulty


def tick_all_batteries(db: Session, iteration: int = 1) -> int:
    """
    Run one full simulation tick across all active batteries.
    Updates telemetry, checks safety, manages slot charging completion, and broadcasts live events.
    """
    batteries = db.query(Battery).filter(
        Battery.is_active == True,
        Battery.status.in_([BatteryStatus.AVAILABLE, BatteryStatus.CHARGING, BatteryStatus.IN_USE]),
    ).all()

    updated_count = 0
    now = datetime.now(timezone.utc)

    for battery in batteries:
        telem = simulate_telemetry(battery, iteration)

        # 1. Record telemetry time-series entry
        record = BatteryTelemetry(
            battery_id=battery.id,
            recorded_at=now,
            soc=telem["new_soc"],
            soh=telem["new_soh"],
            voltage=telem["voltage"],
            current=telem["current"],
            temperature=telem["temperature"],
            power_kw=telem["power_kw"],
            is_charging=telem["is_charging"],
        )
        db.add(record)

        # 2. Update battery dynamic state
        battery.soc = telem["new_soc"]
        battery.soh = telem["new_soh"]

        # 3. Charging completion transition (SOC >= 95%)
        if battery.status == BatteryStatus.CHARGING and battery.soc >= 95.0:
            battery.status = BatteryStatus.AVAILABLE
            if battery.current_slot:
                battery.current_slot.status = SlotStatus.AVAILABLE
                emit_event(
                    event_type="station.availability.changed",
                    data={
                        "station_id": battery.current_slot.station_id,
                        "slot_number": battery.current_slot.slot_number,
                        "slot_status": "AVAILABLE",
                        "battery_uid": battery.battery_uid,
                        "soc": battery.soc,
                    },
                    channel=f"station:{battery.current_slot.station_id}",
                )

            emit_event(
                event_type="battery.status.changed",
                data={
                    "battery_id": battery.id,
                    "battery_uid": battery.battery_uid,
                    "status": "AVAILABLE",
                    "soc": battery.soc,
                },
                channel=f"battery:{battery.battery_uid}",
            )

        # 4. Safety threshold evaluation
        faulty = check_safety(battery, telem, db)
        if faulty:
            battery.status = BatteryStatus.FAULTY
            if battery.current_slot:
                battery.current_slot.status = SlotStatus.FAULT
                emit_event(
                    event_type="station.availability.changed",
                    data={
                        "station_id": battery.current_slot.station_id,
                        "slot_number": battery.current_slot.slot_number,
                        "slot_status": "FAULT",
                        "battery_uid": battery.battery_uid,
                        "reason": "Safety cutoff triggered",
                    },
                    channel=f"station:{battery.current_slot.station_id}",
                )

        # 5. Broadcast live telemetry update over WebSockets
        emit_event(
            event_type="battery.telemetry.updated",
            data={
                "battery_id": battery.id,
                "battery_uid": battery.battery_uid,
                "soc": telem["new_soc"],
                "soh": telem["new_soh"],
                "voltage": telem["voltage"],
                "current": telem["current"],
                "temperature": telem["temperature"],
                "power_kw": telem["power_kw"],
                "is_charging": telem["is_charging"],
                "recorded_at": now.isoformat(),
            },
            channel=f"battery:{battery.battery_uid}",
        )

        updated_count += 1

    db.commit()
    return updated_count
