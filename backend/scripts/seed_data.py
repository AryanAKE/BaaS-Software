"""
BaaS — Realistic Seed Data Script
Populates the database with sample stations, batteries, subscription plans,
and a demo customer account for demonstration purposes.

Run from backend/ directory:
    python scripts/seed_data.py
"""
import sys
import os
from datetime import datetime, timezone, timedelta

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from app.core.database import SessionLocal, engine
from app.core.security import hash_password
from app.models import *  # noqa — ensure all models are loaded

def seed():
    db = SessionLocal()
    try:
        # ── Subscription Plans ────────────────────────────────────────────────
        if db.query(SubscriptionPlan).count() == 0:
            plans = [
                SubscriptionPlan(
                    name="Basic Monthly",
                    description="8 battery swaps per month. Ideal for occasional EV riders.",
                    billing_cycle=BillingCycle.MONTHLY,
                    price_inr=499.0,
                    swaps_included=8,
                    swap_discount_pct=0.0,
                ),
                SubscriptionPlan(
                    name="Pro Monthly",
                    description="Unlimited swaps per month with 10% discount on pay-per-swap.",
                    billing_cycle=BillingCycle.MONTHLY,
                    price_inr=999.0,
                    swaps_included=0,       # 0 = unlimited
                    swap_discount_pct=10.0,
                ),
                SubscriptionPlan(
                    name="Annual Premium",
                    description="Unlimited swaps for a full year. Best value for daily commuters.",
                    billing_cycle=BillingCycle.ANNUAL,
                    price_inr=8999.0,
                    swaps_included=0,
                    swap_discount_pct=15.0,
                ),
                SubscriptionPlan(
                    name="Pay-Per-Swap",
                    description="No commitment. Pay Rs 80 per swap. No monthly fees.",
                    billing_cycle=BillingCycle.PAY_PER_SWAP,
                    price_inr=0.0,
                    swaps_included=0,
                    swap_discount_pct=0.0,
                ),
            ]
            db.add_all(plans)
            db.commit()
            print(f"  [+] Created {len(plans)} subscription plans")
        else:
            print("  [-] Subscription plans already exist, skipping")

        # ── Swap Stations ─────────────────────────────────────────────────────
        if db.query(Station).count() == 0:
            stations_data = [
                {
                    "name": "Koramangala BaaS Hub",
                    "address": "80 Feet Road, Koramangala 4th Block",
                    "city": "Bengaluru", "state": "Karnataka",
                    "latitude": 12.9352, "longitude": 77.6245,
                    "total_slots": 6,
                    "supported_battery_types": "LFP_48V_30AH,LFP_48V_20AH",
                },
                {
                    "name": "Indiranagar Swap Point",
                    "address": "100 Feet Road, Indiranagar",
                    "city": "Bengaluru", "state": "Karnataka",
                    "latitude": 12.9784, "longitude": 77.6408,
                    "total_slots": 4,
                    "supported_battery_types": "LFP_48V_30AH",
                },
                {
                    "name": "HSR Layout BaaS Station",
                    "address": "Sector 7, HSR Layout",
                    "city": "Bengaluru", "state": "Karnataka",
                    "latitude": 12.9116, "longitude": 77.6474,
                    "total_slots": 8,
                    "supported_battery_types": "LFP_48V_30AH,LFP_48V_20AH,LFP_60V_40AH",
                },
                {
                    "name": "Whitefield Tech Park Hub",
                    "address": "ITPL Main Road, Whitefield",
                    "city": "Bengaluru", "state": "Karnataka",
                    "latitude": 12.9862, "longitude": 77.7266,
                    "total_slots": 10,
                    "supported_battery_types": "LFP_48V_30AH,LFP_60V_40AH",
                },
                {
                    "name": "Andheri EV Swap Center",
                    "address": "Link Road, Andheri West",
                    "city": "Mumbai", "state": "Maharashtra",
                    "latitude": 19.1334, "longitude": 72.8313,
                    "total_slots": 6,
                    "supported_battery_types": "LFP_48V_30AH,LFP_48V_20AH",
                },
                {
                    "name": "Bandra BaaS Station",
                    "address": "Turner Road, Bandra West",
                    "city": "Mumbai", "state": "Maharashtra",
                    "latitude": 19.0596, "longitude": 72.8295,
                    "total_slots": 4,
                    "supported_battery_types": "LFP_48V_30AH",
                },
            ]

            created_stations = []
            for sd in stations_data:
                station = Station(status=StationStatus.ACTIVE, **sd)
                db.add(station)
                created_stations.append(station)

            db.commit()
            print(f"  [+] Created {len(created_stations)} stations")

            # ── Station Slots & Batteries ──────────────────────────────────
            battery_counter = 1
            for station in created_stations:
                for slot_num in range(1, station.total_slots + 1):
                    # Create a battery for 80% of slots (rest are empty/charging)
                    battery = None
                    slot_status = SlotStatus.EMPTY

                    if slot_num <= max(1, int(station.total_slots * 0.6)):
                        # 60% of slots: fully charged battery ready to swap
                        bat_uid = f"BAT-{battery_counter:04d}"
                        battery = Battery(
                            battery_uid=bat_uid,
                            qr_code=f"BAAS:BATTERY:{bat_uid}:v1",
                            manufacturer="LithionPower",
                            model_name="LithionPro 48V",
                            battery_type="LFP_48V_30AH",
                            capacity_kwh=1.44,
                            nominal_voltage=48.0,
                            manufacture_date=datetime(2024, 1, 15, tzinfo=timezone.utc),
                            warranty_expiry=datetime(2027, 1, 15, tzinfo=timezone.utc),
                            soh=round(95.0 - (battery_counter % 10) * 0.5, 1),
                            soc=round(90.0 + (battery_counter % 5) * 2, 1),
                            charge_cycles=battery_counter * 3,
                            status=BatteryStatus.AVAILABLE,
                            is_active=True,
                        )
                        db.add(battery)
                        slot_status = SlotStatus.AVAILABLE
                        battery_counter += 1
                    elif slot_num <= max(1, int(station.total_slots * 0.8)):
                        # 20% charging
                        bat_uid = f"BAT-{battery_counter:04d}"
                        battery = Battery(
                            battery_uid=bat_uid,
                            qr_code=f"BAAS:BATTERY:{bat_uid}:v1",
                            manufacturer="LithionPower",
                            model_name="LithionPro 48V",
                            battery_type="LFP_48V_30AH",
                            capacity_kwh=1.44,
                            nominal_voltage=48.0,
                            manufacture_date=datetime(2024, 3, 10, tzinfo=timezone.utc),
                            warranty_expiry=datetime(2027, 3, 10, tzinfo=timezone.utc),
                            soh=round(88.0 - (battery_counter % 5) * 0.8, 1),
                            soc=round(35.0 + (battery_counter % 10) * 4, 1),
                            charge_cycles=battery_counter * 5,
                            status=BatteryStatus.CHARGING,
                            is_active=True,
                        )
                        db.add(battery)
                        slot_status = SlotStatus.CHARGING
                        battery_counter += 1

                    db.flush()  # get battery ID if created

                    slot = StationSlot(
                        station_id=station.id,
                        slot_number=slot_num,
                        status=slot_status,
                        battery_id=battery.id if battery else None,
                    )
                    db.add(slot)

                db.flush()
                if battery:
                    battery.current_slot  # trigger lazy load to validate FK

            db.commit()
            print(f"  [+] Created {battery_counter - 1} batteries and station slots")
        else:
            print("  [-] Stations already exist, skipping")

        # ── Demo Customer Account ─────────────────────────────────────────────
        if not db.query(User).filter(User.email == "demo@baas.com").first():
            demo_user = User(
                full_name="Arjun Sharma",
                email="demo@baas.com",
                phone="+919876543210",
                hashed_password=hash_password("Demo@1234"),
                role=UserRole.CUSTOMER,
                is_active=True,
                is_verified=True,
            )
            db.add(demo_user)
            db.commit()
            db.refresh(demo_user)

            # Add demo vehicle
            vehicle = Vehicle(
                owner_id=demo_user.id,
                make="Ather",
                model="450X",
                year=2023,
                license_plate="KA01AB1234",
                battery_type="LFP_48V_30AH",
                battery_capacity_kwh=2.9,
                is_primary=True,
            )
            db.add(vehicle)
            db.commit()
            print(f"  [+] Created demo customer: demo@baas.com / Demo@1234")
        else:
            print("  [-] Demo account already exists, skipping")

        print("\n[SUCCESS] Seed data complete!")

    except Exception as e:
        db.rollback()
        print(f"\n[ERROR] Seed failed: {e}")
        raise
    finally:
        db.close()


if __name__ == "__main__":
    print("[*] Seeding BaaS database...")
    seed()
