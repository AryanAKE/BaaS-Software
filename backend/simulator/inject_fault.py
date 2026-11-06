"""
BaaS — Repeatable Fault Injection Scenario Generator
Demonstrates Layer 5 Safety System & BMS thermal/electrical protection (SRS NFR-SAF-01 & UML Fig 2).

Usage examples:
  python simulator/inject_fault.py --battery BAT-0002 --fault OVER_TEMPERATURE --value 68.5
  python simulator/inject_fault.py --battery BAT-0003 --fault OVER_VOLTAGE --value 56.2
  python simulator/inject_fault.py --battery BAT-0002 --clear
"""
import argparse
import sys
import os
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from app.core.database import SessionLocal
from app.models.battery import Battery, BatteryTelemetry, BatteryStatus
from app.models.station import StationSlot, SlotStatus
from app.models.safety import SafetyAlert, AlertType, AlertSeverity
from app.core.websocket import emit_event
from simulator.virtual_bms import check_safety


def inject_fault(battery_identifier: str, fault_type: str, custom_value: float | None = None):
    db = SessionLocal()
    try:
        # Resolve battery
        if battery_identifier.isdigit():
            battery = db.get(Battery, int(battery_identifier))
        else:
            battery = db.query(Battery).filter(Battery.battery_uid == battery_identifier).first()

        if not battery:
            print(f"[!] Error: Battery '{battery_identifier}' not found in database.")
            return False

        now = datetime.now(timezone.utc)
        fault_type = fault_type.upper()

        if fault_type == "OVER_TEMPERATURE":
            val = custom_value if custom_value is not None else 68.0
            telem_data = {
                "temperature": val,
                "voltage": battery.nominal_voltage,
                "current": 25.0,
                "new_soh": battery.soh,
                "new_soc": battery.soc,
            }
        elif fault_type == "OVER_VOLTAGE":
            val = custom_value if custom_value is not None else 56.5
            telem_data = {
                "temperature": 32.0,
                "voltage": val,
                "current": 22.0,
                "new_soh": battery.soh,
                "new_soc": 100.0,
            }
        elif fault_type == "UNDER_VOLTAGE":
            val = custom_value if custom_value is not None else 37.5
            telem_data = {
                "temperature": 29.0,
                "voltage": val,
                "current": -5.0,
                "new_soh": battery.soh,
                "new_soc": 5.0,
            }
        elif fault_type == "OVER_CURRENT":
            val = custom_value if custom_value is not None else 48.0
            telem_data = {
                "temperature": 42.0,
                "voltage": battery.nominal_voltage,
                "current": val,
                "new_soh": battery.soh,
                "new_soc": battery.soc,
            }
        else:
            print(f"[!] Unknown fault type: '{fault_type}'. Choose from OVER_TEMPERATURE, OVER_VOLTAGE, UNDER_VOLTAGE, OVER_CURRENT.")
            return False

        # 1. Log anomalous telemetry record
        record = BatteryTelemetry(
            battery_id=battery.id,
            recorded_at=now,
            soc=telem_data["new_soc"],
            soh=telem_data["new_soh"],
            voltage=telem_data["voltage"],
            current=telem_data["current"],
            temperature=telem_data["temperature"],
            power_kw=round(abs(telem_data["voltage"] * telem_data["current"]) / 1000.0, 3),
            is_charging=False,
        )
        db.add(record)

        # 2. Trigger safety system check
        faulty = check_safety(battery, telem_data, db)

        # 3. Transition states if safety cutoff triggered
        if faulty:
            battery.status = BatteryStatus.FAULTY
            if battery.current_slot:
                battery.current_slot.status = SlotStatus.FAULT

        db.commit()

        print(f"[+] FAULT INJECTED SUCCESSFULLY")
        print(f"    Battery:     {battery.battery_uid} (ID: {battery.id})")
        print(f"    Fault Type:  {fault_type}")
        print(f"    Reading:     {val}")
        print(f"    New Status:  {battery.status.value}")
        if battery.current_slot:
            print(f"    Rack Slot:   Slot #{battery.current_slot.slot_number} -> {battery.current_slot.status.value}")
        print(f"    Real-Time:   WebSocket event 'safety.alert.created' broadcast on channel 'safety.alerts'")
        return True
    finally:
        db.close()


def clear_fault(battery_identifier: str):
    db = SessionLocal()
    try:
        if battery_identifier.isdigit():
            battery = db.get(Battery, int(battery_identifier))
        else:
            battery = db.query(Battery).filter(Battery.battery_uid == battery_identifier).first()

        if not battery:
            print(f"[!] Error: Battery '{battery_identifier}' not found.")
            return False

        # 1. Resolve active safety alerts for this battery
        alerts = db.query(SafetyAlert).filter(
            SafetyAlert.battery_id == battery.id,
            SafetyAlert.is_resolved == False,
        ).all()
        for a in alerts:
            a.is_resolved = True

        # 2. Enforce safety & maintenance conditions before determining target status
        from simulator.virtual_bms import SOH_WARNING
        if battery.soh < SOH_WARNING:
            battery.status = BatteryStatus.RETIRED
            if battery.current_slot:
                battery.current_slot.status = SlotStatus.FAULT
            db.commit()
            print(f"[!] Warning: Battery {battery.battery_uid} has degraded health (SOH {battery.soh}% < {SOH_WARNING}%). Marked RETIRED; slot quarantined.")
            return True

        # In-vehicle check
        if not battery.current_slot:
            battery.status = BatteryStatus.IN_USE
            db.commit()
            print(f"[+] Battery {battery.battery_uid} cleared and active in vehicle (SOC: {battery.soc}%).")
            return True

        # In station slot: only mark AVAILABLE if SOC >= 95.0%; otherwise place in CHARGING
        if battery.soc >= 95.0:
            target_status = BatteryStatus.AVAILABLE
            slot_status = SlotStatus.AVAILABLE
        else:
            target_status = BatteryStatus.CHARGING
            slot_status = SlotStatus.CHARGING

        battery.status = target_status
        battery.current_slot.status = slot_status
        db.commit()

        # Emit recovery events
        emit_event(
            event_type="battery.status.changed",
            data={"battery_id": battery.id, "battery_uid": battery.battery_uid, "status": target_status.value, "soc": battery.soc},
            channel=f"battery:{battery.battery_uid}",
        )
        if battery.current_slot:
            emit_event(
                event_type="station.availability.changed",
                data={
                    "station_id": battery.current_slot.station_id,
                    "slot_number": battery.current_slot.slot_number,
                    "slot_status": slot_status.value,
                },
                channel=f"station:{battery.current_slot.station_id}",
            )

        print(f"[+] FAULT CLEARED WITH SAFETY VALIDATION")
        print(f"    Battery:     {battery.battery_uid} -> {target_status.value} (SOC: {battery.soc}%, SOH: {battery.soh}%)")
        print(f"    Rack Slot:   Slot #{battery.current_slot.slot_number} -> {slot_status.value}")
        print(f"    Resolved:    {len(alerts)} active safety alert(s)")
        return True
    finally:
        db.close()


def main():
    parser = argparse.ArgumentParser(description="BaaS Hardware Safety Fault Injection Tool")
    parser.add_argument("--battery", type=str, default="BAT-0002", help="Battery UID or numeric ID (e.g. BAT-0002)")
    parser.add_argument("--fault", type=str, choices=["OVER_TEMPERATURE", "OVER_VOLTAGE", "UNDER_VOLTAGE", "OVER_CURRENT"],
                        default="OVER_TEMPERATURE", help="Type of electrical or thermal fault")
    parser.add_argument("--value", type=float, default=None, help="Custom sensor value to inject")
    parser.add_argument("--clear", action="store_true", help="Clear all faults and restore battery to AVAILABLE")

    args = parser.parse_args()

    if args.clear:
        clear_fault(args.battery)
    else:
        inject_fault(args.battery, args.fault, args.value)


if __name__ == "__main__":
    main()
