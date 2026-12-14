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

from app.core.database import SessionLocal, engine, Base
from app.core.security import hash_password
from app.models import *  # noqa — ensure all models are loaded

def seed():
    Base.metadata.create_all(bind=engine)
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

        # ── EV Charging Stations (Sonitpur District, Assam) ───────────────────
        sonitpur_stations = [
            {
                "name": "Ashutosh Motors EV Charging Station",
                "address": "Borpukharipar, Dekargaon, Tezpur",
                "city": "Tezpur", "state": "Assam",
                "latitude": 26.6782, "longitude": 92.7652,
                "total_slots": 6,
                "supported_battery_types": "LFP_48V_30AH,LFP_48V_20AH",
            },
            {
                "name": "Udmari Salnibari EV Charging Hub",
                "address": "Udmari, Near Air Force Station, Dekargaon",
                "city": "Dekargaon", "state": "Assam",
                "latitude": 26.6845, "longitude": 92.7580,
                "total_slots": 6,
                "supported_battery_types": "LFP_48V_30AH",
            },
            {
                "name": "Kacharigaon Tezpur EV Station",
                "address": "Kacharigaon, Kamarchuburi, Tezpur",
                "city": "Tezpur", "state": "Assam",
                "latitude": 26.6340, "longitude": 92.7933,
                "total_slots": 6,
                "supported_battery_types": "LFP_48V_30AH,LFP_48V_20AH,LFP_60V_40AH",
            },
            {
                "name": "Lokhra Paruwa Chariali EV Point",
                "address": "Paruwa Chariali, Lokhra, Tezpur",
                "city": "Tezpur", "state": "Assam",
                "latitude": 26.6660, "longitude": 92.8110,
                "total_slots": 4,
                "supported_battery_types": "LFP_48V_30AH,LFP_60V_40AH",
            },
            {
                "name": "Nirmal Statiq EV Hub (Bihaguri)",
                "address": "Niraiati Gaon, Bihaguri, Pithakowa",
                "city": "Bihaguri", "state": "Assam",
                "latitude": 26.6728, "longitude": 92.6713,
                "total_slots": 6,
                "supported_battery_types": "LFP_48V_30AH,LFP_48V_20AH",
            },
            {
                "name": "Balipara NH-52 EV Charging Hub",
                "address": "NES Balipara, Bamgaon, NH-52",
                "city": "Balipara", "state": "Assam",
                "latitude": 26.8225, "longitude": 92.7799,
                "total_slots": 4,
                "supported_battery_types": "LFP_48V_30AH",
            },
        ]

        if db.query(Station).count() == 0:
            stations_data = sonitpur_stations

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
                            capacity_kwh=2.9,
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
                            capacity_kwh=2.9,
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
            existing_stations = db.query(Station).order_by(Station.id.asc()).all()
            if existing_stations and any(s.state != "Assam" for s in existing_stations):
                for idx, st in enumerate(existing_stations):
                    if idx < len(sonitpur_stations):
                        sd = sonitpur_stations[idx]
                        st.name = sd["name"]
                        st.address = sd["address"]
                        st.city = sd["city"]
                        st.state = sd["state"]
                        st.latitude = sd["latitude"]
                        st.longitude = sd["longitude"]
                        st.supported_battery_types = sd["supported_battery_types"]
                        st.status = StationStatus.ACTIVE
                db.commit()
                print(f"  [+] Migrated {min(len(existing_stations), len(sonitpur_stations))} stations to Sonitpur District, Assam")
            else:
                print("  [-] Sonitpur stations already exist, skipping")

        # ── Demo Customer Account ─────────────────────────────────────────────
        demo_user = db.query(User).filter(User.email == "demo@baas.com").first()
        if not demo_user:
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
            print(f"  [+] Created demo customer: demo@baas.com / Demo@1234")
        else:
            print("  [-] Demo account already exists")

        # ── Demo Vehicles ─────────────────────────────────────────────────────
        if db.query(Vehicle).filter(Vehicle.owner_id == demo_user.id).count() == 0:
            v1 = Vehicle(
                owner_id=demo_user.id,
                make="Ather",
                model="450X",
                year=2023,
                license_plate="KA01AB1234",
                battery_type="LFP_48V_30AH",
                battery_capacity_kwh=2.9,
                is_primary=True,
            )
            v2 = Vehicle(
                owner_id=demo_user.id,
                make="Hyundai",
                model="Creta EV",
                year=2024,
                license_plate="MH02EV2024",
                battery_type="LFP_48V_30AH",
                battery_capacity_kwh=45.0,
                is_primary=False,
            )
            db.add_all([v1, v2])
            db.commit()
            print(f"  [+] Added demo vehicles: Ather 450X & Hyundai Creta EV")
        else:
            # If only 1 vehicle exists, add the second one
            if db.query(Vehicle).filter(Vehicle.owner_id == demo_user.id).count() == 1:
                v2 = Vehicle(
                    owner_id=demo_user.id,
                    make="Hyundai",
                    model="Creta EV",
                    year=2024,
                    license_plate="MH02EV2024",
                    battery_type="LFP_48V_30AH",
                    battery_capacity_kwh=45.0,
                    is_primary=False,
                )
                db.add(v2)
                db.commit()
                print(f"  [+] Added second vehicle: Hyundai Creta EV")

        # ── Demo Active Subscription ──────────────────────────────────────────
        active_sub = db.query(UserSubscription).filter(
            UserSubscription.user_id == demo_user.id,
            UserSubscription.is_active == True,
        ).first()
        if not active_sub:
            pro_plan = db.query(SubscriptionPlan).filter(SubscriptionPlan.name.like("%Pro%")).first()
            if not pro_plan:
                pro_plan = db.query(SubscriptionPlan).first()
            if pro_plan:
                now = datetime.now(timezone.utc)
                sub = UserSubscription(
                    user_id=demo_user.id,
                    plan_id=pro_plan.id,
                    started_at=now - timedelta(days=5),
                    expires_at=now + timedelta(days=25),
                    swaps_used=3,
                    is_active=True,
                )
                db.add(sub)
                db.commit()
                print(f"  [+] Attached active subscription: {pro_plan.name}")

        # ── Demo Installed Battery & Swap History ──────────────────────────────
        demo_swap = db.query(SwapHistory).filter(SwapHistory.customer_id == demo_user.id).first()
        station = db.query(Station).first()
        station_id = station.id if station else 1

        # Look for battery or create deployed battery
        deployed_battery = db.query(Battery).filter(Battery.status == BatteryStatus.IN_USE).first()
        if not deployed_battery:
            # Take BAT-0001 or first battery
            first_bat = db.query(Battery).first()
            if first_bat:
                first_bat.status = BatteryStatus.IN_USE
                first_bat.soc = 78.0
                first_bat.soh = 94.0
                first_bat.capacity_kwh = 2.9
                deployed_battery = first_bat
                db.commit()
            else:
                deployed_battery = Battery(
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
                db.add(deployed_battery)
                db.commit()
                db.refresh(deployed_battery)

        if not demo_swap and deployed_battery:
            now = datetime.now(timezone.utc)
            demo_swap = SwapHistory(
                customer_id=demo_user.id,
                station_id=station_id,
                battery_given_id=deployed_battery.id,
                battery_returned_id=None,
                swap_started_at=now - timedelta(days=1),
                swap_completed_at=now - timedelta(days=1) + timedelta(minutes=3),
                duration_seconds=180,
                battery_given_soc=deployed_battery.soc,
                battery_returned_soc=22.0,
                amount_charged=0.0,
                currency="INR",
            )
            db.add(demo_swap)
            db.commit()
            print(f"  [+] Created initial completed swap linking battery {deployed_battery.battery_uid}")

        # ── Seed Telemetry Records for Battery ─────────────────────────────────
        if deployed_battery and db.query(BatteryTelemetry).filter(BatteryTelemetry.battery_id == deployed_battery.id).count() == 0:
            now = datetime.now(timezone.utc)
            telemetry_records = []
            for i in range(20):
                rec_time = now - timedelta(minutes=(20 - i) * 15)
                rec = BatteryTelemetry(
                    battery_id=deployed_battery.id,
                    recorded_at=rec_time,
                    soc=round(deployed_battery.soc - (20 - i) * 0.4, 1),
                    soh=deployed_battery.soh,
                    voltage=round(deployed_battery.nominal_voltage + 1.2 - (20 - i) * 0.05, 2),
                    current=round(4.5 + (i % 3) * 0.3, 2),
                    temperature=round(27.5 + (i % 4) * 0.8, 1),
                    power_kw=round(0.22 + (i % 3) * 0.02, 3),
                    is_charging=False,
                )
                telemetry_records.append(rec)
            db.add_all(telemetry_records)
            db.commit()
            print(f"  [+] Seeded 20 telemetry records for {deployed_battery.battery_uid}")

        # ── Master Operator + Individual Station Operators ───────────────────
        op_user = db.query(User).filter(User.email == "operator@baas.com").first()
        if not op_user:
            op_user = User(
                full_name="Vikram Patel",
                email="operator@baas.com",
                phone="+919800011223",
                hashed_password=hash_password("Operator@1234"),
                role=UserRole.OPERATOR,
                is_active=True,
                is_verified=True,
            )
            db.add(op_user)
            db.commit()
            db.refresh(op_user)
            print("  [+] Created master operator: operator@baas.com / Operator@1234")
        else:
            print("  [-] Master operator account already exists")

        station_operator_profiles = [
            ("Rajiv Bora", "ashutosh.ops@baas.com", "+919800011201"),
            ("Priya Kalita", "udmari.ops@baas.com", "+919800011202"),
            ("Ankur Das", "kacharigaon.ops@baas.com", "+919800011203"),
            ("Meera Gogoi", "lokhra.ops@baas.com", "+919800011204"),
            ("Dipankar Sharma", "nirmal.ops@baas.com", "+919800011205"),
            ("Neha Hazarika", "balipara.ops@baas.com", "+919800011206"),
        ]
        all_stations = db.query(Station).order_by(Station.id.asc()).all()
        for idx, st in enumerate(all_stations):
            if idx < len(station_operator_profiles):
                full_name, email, phone = station_operator_profiles[idx]
                st_op = db.query(User).filter(User.email == email).first()
                if not st_op:
                    st_op = User(
                        full_name=full_name,
                        email=email,
                        phone=phone,
                        hashed_password=hash_password("Operator@1234"),
                        role=UserRole.OPERATOR,
                        is_active=True,
                        is_verified=True,
                    )
                    db.add(st_op)
                    db.flush()
                if st.operator_id is None or (op_user and st.operator_id == op_user.id):
                    st.operator_id = st_op.id
            elif st.operator_id is None and op_user:
                st.operator_id = op_user.id
        db.commit()

        # Ensure charging batteries have active ChargingSession entries
        charging_slots = (
            db.query(StationSlot)
            .filter(StationSlot.status == SlotStatus.CHARGING, StationSlot.battery_id.isnot(None))
            .all()
        )
        now = datetime.now(timezone.utc)
        for c_slot in charging_slots:
            has_open = (
                db.query(ChargingSession)
                .filter(ChargingSession.battery_id == c_slot.battery_id, ChargingSession.is_completed == False)
                .first()
            )
            if not has_open:
                db.add(
                    ChargingSession(
                        battery_id=c_slot.battery_id,
                        station_id=c_slot.station_id,
                        slot_id=c_slot.id,
                        started_at=now - timedelta(minutes=18),
                        soc_start=max(10.0, round((c_slot.battery.soc if c_slot.battery else 40.0) - 18.0, 1)),
                        energy_delivered_kwh=0.25,
                        is_completed=False,
                    )
                )
        db.commit()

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
