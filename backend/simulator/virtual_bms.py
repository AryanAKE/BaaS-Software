"""
BaaS — Virtual BMS (Battery Management System) Simulator
Generates realistic telemetry and applies SOC/SOH degradation.
Safety thresholds trigger alerts and auto-mark batteries as FAULTY.
"""
import random
import math
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models.battery import Battery, BatteryTelemetry, BatteryStatus
from app.models.station import StationSlot, SlotStatus
from app.models.safety import SafetyAlert, AlertType, AlertSeverity

# ── Safety Thresholds ────────────────────────────────────────────────────────
TEMP_WARNING   = 55.0   # °C
TEMP_CRITICAL  = 65.0   # °C
VOLTAGE_MAX    = 54.6   # V (for 48V LFP — fully charged)
VOLTAGE_MIN    = 40.0   # V (cutoff)
CURRENT_MAX    = 45.0   # A
SOH_WARNING    = 70.0   # %


def _simulate_telemetry(battery: Battery, iteration: int) -> dict:
    """Generate realistic telemetry for one battery for one tick."""
    is_charging = battery.status == BatteryStatus.CHARGING

    # Voltage follows SOC for LFP (relatively flat curve)
    soc = battery.soc
    if is_charging:
        # Charge rate: roughly 0.5–1.5% SOC per tick depending on current
        charge_rate = random.uniform(0.5, 1.5)
        new_soc = min(100.0, soc + charge_rate)
        current = random.uniform(15.0, 30.0)   # positive = charging
        voltage = 48.0 + (new_soc / 100.0) * 6.6    # 48V–54.6V range
        power_kw = (voltage * current) / 1000.0
    else:
        # Idle with tiny self-discharge
        new_soc = max(0.0, soc - random.uniform(0.0, 0.05))
        current = random.uniform(-2.0, -0.5)    # tiny discharge
        voltage = 40.0 + (new_soc / 100.0) * 14.6   # 40V–54.6V
        power_kw = abs(voltage * current) / 1000.0

    # Temperature: ambient + heat from charging
    ambient = 28.0 + random.uniform(-2.0, 2.0)
    charging_heat = (current / 30.0) * 12.0 if is_charging else 0.0
    # Small random walk on temperature
    temp = ambient + charging_heat + random.uniform(-1.0, 1.0)

    # SOH degrades very slowly over charge cycles
    soh = battery.soh - (random.uniform(0.0, 0.001) if is_charging else 0.0)
    soh = round(max(0.0, soh), 2)

    return {
        "new_soc": round(new_soc, 2),
        "new_soh": soh,
        "voltage": round(voltage, 2),
        "current": round(current, 2),
        "temperature": round(temp, 2),
        "power_kw": round(power_kw, 3),
        "is_charging": is_charging,
    }


def _check_safety(battery: Battery, telemetry: dict, db: Session) -> bool:
    """
    Evaluate telemetry against safety thresholds.
    Returns True if battery was flagged as FAULTY.
    """
    temp = telemetry["temperature"]
    voltage = telemetry["voltage"]
    current = abs(telemetry["current"])
    soh = telemetry["new_soh"]
    faulty = False

    def _create_alert(alert_type, severity, message, triggered, threshold):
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

    if temp >= TEMP_CRITICAL:
        _create_alert(AlertType.OVER_TEMPERATURE, AlertSeverity.CRITICAL,
                      f"CRITICAL: Battery temperature {temp}°C exceeds safe limit {TEMP_CRITICAL}°C",
                      temp, TEMP_CRITICAL)
        faulty = True
    elif temp >= TEMP_WARNING:
        _create_alert(AlertType.OVER_TEMPERATURE, AlertSeverity.WARNING,
                      f"WARNING: Battery temperature {temp}°C approaching limit",
                      temp, TEMP_WARNING)

    if voltage > VOLTAGE_MAX:
        _create_alert(AlertType.OVER_VOLTAGE, AlertSeverity.CRITICAL,
                      f"CRITICAL: Voltage {voltage}V exceeds max {VOLTAGE_MAX}V",
                      voltage, VOLTAGE_MAX)
        faulty = True
    elif voltage < VOLTAGE_MIN and battery.status != BatteryStatus.CHARGING:
        _create_alert(AlertType.UNDER_VOLTAGE, AlertSeverity.CRITICAL,
                      f"CRITICAL: Voltage {voltage}V below minimum {VOLTAGE_MIN}V",
                      voltage, VOLTAGE_MIN)
        faulty = True

    if current > CURRENT_MAX:
        _create_alert(AlertType.OVER_CURRENT, AlertSeverity.WARNING,
                      f"WARNING: Current {current}A exceeds safe {CURRENT_MAX}A",
                      current, CURRENT_MAX)

    if soh < SOH_WARNING:
        _create_alert(AlertType.LOW_SOH, AlertSeverity.WARNING,
                      f"WARNING: Battery health {soh}% — consider retirement",
                      soh, SOH_WARNING)

    return faulty


def tick_all_batteries(db: Session, iteration: int) -> int:
    """
    Run one simulation tick for all active batteries.
    Returns the number of batteries updated.
    """
    batteries = db.query(Battery).filter(
        Battery.is_active == True,
        Battery.status.in_([BatteryStatus.AVAILABLE, BatteryStatus.CHARGING]),
    ).all()

    updated = 0
    for battery in batteries:
        telem = _simulate_telemetry(battery, iteration)

        # Write telemetry record
        record = BatteryTelemetry(
            battery_id=battery.id,
            recorded_at=datetime.now(timezone.utc),
            soc=telem["new_soc"],
            soh=telem["new_soh"],
            voltage=telem["voltage"],
            current=telem["current"],
            temperature=telem["temperature"],
            power_kw=telem["power_kw"],
            is_charging=telem["is_charging"],
        )
        db.add(record)

        # Update battery live fields
        battery.soc = telem["new_soc"]
        battery.soh = telem["new_soh"]

        # If charging completed (SOC >= 95%), mark as AVAILABLE
        if battery.status == BatteryStatus.CHARGING and battery.soc >= 95.0:
            battery.status = BatteryStatus.AVAILABLE
            # Update the slot status too
            if battery.current_slot:
                battery.current_slot.status = SlotStatus.AVAILABLE

        # Safety check
        faulty = _check_safety(battery, telem, db)
        if faulty:
            battery.status = BatteryStatus.FAULTY
            if battery.current_slot:
                battery.current_slot.status = SlotStatus.FAULT

        updated += 1

    db.commit()
    return updated
