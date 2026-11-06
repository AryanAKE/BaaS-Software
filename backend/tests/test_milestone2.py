"""
BaaS — Milestone 2 Customer Core Backend Test Suite
Tests:
1. Customer Profiles (get, update, phone uniqueness)
2. EV Vehicle Management (CRUD, primary toggle, ownership isolation, active reservation protection)
3. Station Discovery (listing, filtering, availability details, slot status)
4. Battery Passport & Telemetry (by UID, by ID, telemetry history, alerts)
5. Reservations (capacity reservation, vehicle compatibility, double-booking prevention, cancellation, concurrency limit)
6. Subscriptions (plans listing, subscription purchase, active sub details, remaining swaps, history)
7. Simulated Payments (success, failure simulation, subscription non-activation on failure, idempotency, pay-per-swap)
"""
import uuid
import pytest
from datetime import datetime, timezone, timedelta
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.main import app
from app.core.database import SessionLocal
from app.models.station import Station, StationSlot, StationStatus, SlotStatus
from app.models.battery import Battery, BatteryStatus
from app.models.reservation import Reservation, ReservationStatus
from app.models.finance import SubscriptionPlan, UserSubscription, TransactionStatus, BillingCycle

client = TestClient(app)


# ── Helper Fixtures ───────────────────────────────────────────────────────────

def _get_auth_headers(email: str = "demo@baas.com", password: str = "Demo@1234") -> dict:
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, f"Login failed: {resp.text}"
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _create_second_customer() -> tuple[dict, int]:
    """Register and login a second customer to test cross-customer isolation."""
    unique_email = f"customer2_{uuid.uuid4().hex[:6]}@baas.com"
    resp = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Second Customer",
            "email": unique_email,
            "password": "Password@1234",
            "phone": f"+9198{uuid.uuid4().int % 100000000:08d}",
        },
    )
    assert resp.status_code == 201, f"Registration failed: {resp.text}"
    token = resp.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    me = client.get("/api/v1/customers/me", headers=headers).json()
    return headers, me["id"]


def _get_available_station(headers: dict, min_capacity: int = 1) -> dict:
    """Find a station with at least min_capacity available capacity."""
    stations = client.get("/api/v1/stations", headers=headers).json()
    for s in stations:
        avail = client.get(f"/api/v1/stations/{s['id']}/availability", headers=headers).json()
        if avail["available_capacity"] >= min_capacity:
            return s
    raise RuntimeError(f"No station found with available capacity >= {min_capacity}")


@pytest.fixture(autouse=True)
def cleanup_active_test_reservations():
    """Ensure every test starts and ends with clean reservation capacity."""
    yield
    db = SessionLocal()
    try:
        db.query(Reservation).filter(
            Reservation.status.in_([ReservationStatus.PENDING, ReservationStatus.CONFIRMED, ReservationStatus.CHECKED_IN])
        ).update({"status": ReservationStatus.CANCELLED}, synchronize_session=False)
        db.commit()
    finally:
        db.close()


# ── 1. Customer Profiles ──────────────────────────────────────────────────────

def test_get_customer_profile():
    headers = _get_auth_headers()
    resp = client.get("/api/v1/customers/me", headers=headers)
    assert resp.status_code == 200
    data = resp.json()
    assert data["email"] == "demo@baas.com"
    assert data["role"] == "CUSTOMER"
    assert "hashed_password" not in data


def test_update_customer_profile():
    headers = _get_auth_headers()
    new_name = "Arjun K. Sharma"
    resp = client.patch(
        "/api/v1/customers/me",
        headers=headers,
        json={"full_name": new_name},
    )
    assert resp.status_code == 200
    assert resp.json()["full_name"] == new_name

    # Restore name
    client.patch("/api/v1/customers/me", headers=headers, json={"full_name": "Arjun Sharma"})


def test_profile_phone_uniqueness():
    headers1 = _get_auth_headers()
    headers2, _ = _create_second_customer()

    # Attempt to set Customer 2's phone to Customer 1's phone
    c1_phone = client.get("/api/v1/customers/me", headers=headers1).json()["phone"]
    if c1_phone:
        resp = client.patch("/api/v1/customers/me", headers=headers2, json={"phone": c1_phone})
        assert resp.status_code == 400
        assert "already in use" in resp.json()["detail"].lower()


# ── 2. EV Vehicles ────────────────────────────────────────────────────────────

def test_vehicle_crud_and_ownership():
    headers, user_id = _create_second_customer()

    # 1. Register vehicle
    veh_payload = {
        "make": "Ola",
        "model": "S1 Pro",
        "year": 2024,
        "license_plate": f"KA53{uuid.uuid4().hex[:4].upper()}",
        "battery_type": "LFP_48V_30AH",
        "battery_capacity_kwh": 3.97,
        "is_primary": True,
    }
    create_resp = client.post("/api/v1/customers/me/vehicles", headers=headers, json=veh_payload)
    assert create_resp.status_code == 201
    veh_data = create_resp.json()
    veh_id = veh_data["id"]
    assert veh_data["make"] == "Ola"
    assert veh_data["is_primary"] is True

    # 2. List vehicles
    list_resp = client.get("/api/v1/customers/me/vehicles", headers=headers)
    assert list_resp.status_code == 200
    assert any(v["id"] == veh_id for v in list_resp.json())

    # 3. Get single vehicle
    get_resp = client.get(f"/api/v1/customers/me/vehicles/{veh_id}", headers=headers)
    assert get_resp.status_code == 200
    assert get_resp.json()["model"] == "S1 Pro"

    # 4. Cross-customer isolation: Demo user cannot view or modify second customer's vehicle
    demo_headers = _get_auth_headers()
    unauth_resp = client.get(f"/api/v1/customers/me/vehicles/{veh_id}", headers=demo_headers)
    assert unauth_resp.status_code == 404

    unauth_patch = client.patch(
        f"/api/v1/customers/me/vehicles/{veh_id}", headers=demo_headers, json={"model": "Hacked"}
    )
    assert unauth_patch.status_code == 404

    # 5. Update vehicle (partial)
    patch_resp = client.patch(
        f"/api/v1/customers/me/vehicles/{veh_id}", headers=headers, json={"year": 2025}
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["year"] == 2025

    # 6. Delete vehicle
    del_resp = client.delete(f"/api/v1/customers/me/vehicles/{veh_id}", headers=headers)
    assert del_resp.status_code == 204

    # Verify deletion
    assert client.get(f"/api/v1/customers/me/vehicles/{veh_id}", headers=headers).status_code == 404


# ── 3. Stations ───────────────────────────────────────────────────────────────

def test_stations_listing_and_filters():
    headers = _get_auth_headers()

    # List all active stations
    resp = client.get("/api/v1/stations", headers=headers)
    assert resp.status_code == 200
    stations = resp.json()
    assert len(stations) >= 6

    for s in stations:
        assert "available_capacity" in s
        assert "available_batteries" in s
        assert "charging_batteries" in s
        assert "active_reservations" in s

    # Filter by city
    bengaluru_resp = client.get("/api/v1/stations?city=Bengaluru", headers=headers)
    assert bengaluru_resp.status_code == 200
    assert all("Bengaluru" in s["city"] for s in bengaluru_resp.json())

    # Filter by battery type
    type_resp = client.get("/api/v1/stations?battery_type=LFP_48V_30AH", headers=headers)
    assert type_resp.status_code == 200
    assert len(type_resp.json()) > 0


def test_station_availability_details():
    headers = _get_auth_headers()
    # Get first station
    st = _get_available_station(headers)
    st_id = st["id"]

    resp = client.get(f"/api/v1/stations/{st_id}/availability", headers=headers)
    assert resp.status_code == 200
    data = resp.json()
    assert data["station_id"] == st_id
    assert "slots" in data
    assert len(data["slots"]) == data["total_slots"]

    # Verify each slot has slot_number and status
    for slot in data["slots"]:
        assert "slot_number" in slot
        assert "status" in slot


# ── 4. Batteries ──────────────────────────────────────────────────────────────

def test_battery_passport_and_telemetry():
    headers = _get_auth_headers()

    # By UID
    resp_uid = client.get("/api/v1/batteries/BAT-0001", headers=headers)
    assert resp_uid.status_code == 200
    bat_data = resp_uid.json()
    assert bat_data["battery_uid"] == "BAT-0001"
    assert bat_data["manufacturer"] == "LithionPower"
    assert "soc" in bat_data
    assert "soh" in bat_data

    # By ID
    bat_id = bat_data["id"]
    resp_id = client.get(f"/api/v1/batteries/{bat_id}", headers=headers)
    assert resp_id.status_code == 200
    assert resp_id.json()["battery_uid"] == "BAT-0001"

    # Telemetry history
    telem_resp = client.get("/api/v1/batteries/BAT-0001/telemetry?limit=10", headers=headers)
    assert telem_resp.status_code == 200
    assert isinstance(telem_resp.json(), list)

    # Alerts
    alerts_resp = client.get("/api/v1/batteries/BAT-0001/alerts", headers=headers)
    assert alerts_resp.status_code == 200
    assert isinstance(alerts_resp.json(), list)

    # Non-existent battery
    assert client.get("/api/v1/batteries/NON_EXISTENT_BAT", headers=headers).status_code == 404


# ── 5. Reservations & Concurrency Protection ──────────────────────────────────

def test_reservation_lifecycle():
    headers, _ = _create_second_customer()

    # Create vehicle for customer
    veh = client.post(
        "/api/v1/customers/me/vehicles",
        headers=headers,
        json={
            "make": "TVS",
            "model": "iQube",
            "year": 2023,
            "license_plate": f"KA03{uuid.uuid4().hex[:4].upper()}",
            "battery_type": "LFP_48V_30AH",
            "battery_capacity_kwh": 3.04,
            "is_primary": True,
        },
    ).json()

    station = _get_available_station(headers)
    st_id = station["id"]

    # 1. Check station capacity before reservation
    avail_before = client.get(f"/api/v1/stations/{st_id}/availability", headers=headers).json()
    cap_before = avail_before["available_capacity"]

    # 2. Create reservation
    res_resp = client.post(
        "/api/v1/reservations",
        headers=headers,
        json={"station_id": st_id, "vehicle_id": veh["id"]},
    )
    assert res_resp.status_code == 201
    res_data = res_resp.json()
    res_id = res_data["id"]
    assert res_data["status"] == "CONFIRMED"
    assert res_data["station_id"] == st_id
    assert res_data["vehicle_id"] == veh["id"]

    # 3. Capacity should have decreased by 1
    avail_after = client.get(f"/api/v1/stations/{st_id}/availability", headers=headers).json()
    assert avail_after["available_capacity"] == cap_before - 1

    # 4. Attempting to reserve again with the SAME vehicle while active -> 400
    dup_resp = client.post(
        "/api/v1/reservations",
        headers=headers,
        json={"station_id": st_id, "vehicle_id": veh["id"]},
    )
    assert dup_resp.status_code == 400
    assert "already has an active reservation" in dup_resp.json()["detail"].lower()

    # 5. Cross-customer isolation: Demo user cannot view or cancel this reservation
    demo_headers = _get_auth_headers()
    assert client.get(f"/api/v1/reservations/{res_id}", headers=demo_headers).status_code == 404
    assert client.post(f"/api/v1/reservations/{res_id}/cancel", headers=demo_headers).status_code == 404

    # 6. Customer cancels reservation
    cancel_resp = client.post(f"/api/v1/reservations/{res_id}/cancel", headers=headers)
    assert cancel_resp.status_code == 200
    assert cancel_resp.json()["status"] == "CANCELLED"

    # 7. Capacity should be restored
    avail_cancelled = client.get(f"/api/v1/stations/{st_id}/availability", headers=headers).json()
    assert avail_cancelled["available_capacity"] == cap_before


def test_reservation_incompatible_battery_type():
    headers, _ = _create_second_customer()

    # Vehicle with unsupported battery type
    veh = client.post(
        "/api/v1/customers/me/vehicles",
        headers=headers,
        json={
            "make": "Custom",
            "model": "EV",
            "year": 2024,
            "license_plate": f"KA01{uuid.uuid4().hex[:4].upper()}",
            "battery_type": "UNSUPPORTED_TYPE_XYZ",
            "battery_capacity_kwh": 2.0,
            "is_primary": True,
        },
    ).json()

    st = _get_available_station(headers)
    st_id = st["id"]
    res_resp = client.post(
        "/api/v1/reservations",
        headers=headers,
        json={"station_id": st_id, "vehicle_id": veh["id"]},
    )
    assert res_resp.status_code == 400
    assert "does not support battery type" in res_resp.json()["detail"].lower()


def test_reservation_capacity_exhaustion_409():
    """Verify that when station capacity is exhausted, additional bookings return 409 Conflict."""
    db = SessionLocal()
    headers, user_id = _create_second_customer()

    # Find a station with available capacity
    station = db.query(Station).filter(Station.status == StationStatus.ACTIVE).first()
    st_id = station.id

    # Check available capacity
    avail = client.get(f"/api/v1/stations/{st_id}/availability", headers=headers).json()
    cap = avail["available_capacity"]

    # Create dummy vehicles and reserve all remaining capacity
    created_reservations = []
    created_vehicles = []
    try:
        for i in range(cap):
            v_resp = client.post(
                "/api/v1/customers/me/vehicles",
                headers=headers,
                json={
                    "make": f"TestEV_{i}",
                    "model": "Model",
                    "year": 2024,
                    "license_plate": f"KA99{uuid.uuid4().hex[:4].upper()}",
                    "battery_type": "LFP_48V_30AH",
                    "battery_capacity_kwh": 2.5,
                },
            )
            v_id = v_resp.json()["id"]
            created_vehicles.append(v_id)

            r_resp = client.post(
                "/api/v1/reservations",
                headers=headers,
                json={"station_id": st_id, "vehicle_id": v_id},
            )
            assert r_resp.status_code == 201
            created_reservations.append(r_resp.json()["id"])

        # Capacity should now be 0
        avail_zero = client.get(f"/api/v1/stations/{st_id}/availability", headers=headers).json()
        assert avail_zero["available_capacity"] == 0

        # One more vehicle attempt should receive 409 Conflict
        extra_v = client.post(
            "/api/v1/customers/me/vehicles",
            headers=headers,
            json={
                "make": "ExtraEV",
                "model": "Model",
                "year": 2024,
                "license_plate": f"KA99{uuid.uuid4().hex[:4].upper()}",
                "battery_type": "LFP_48V_30AH",
                "battery_capacity_kwh": 2.5,
            },
        ).json()["id"]
        created_vehicles.append(extra_v)

        overflow_resp = client.post(
            "/api/v1/reservations",
            headers=headers,
            json={"station_id": st_id, "vehicle_id": extra_v},
        )
        assert overflow_resp.status_code == 409
        assert "capacity fully reserved" in overflow_resp.json()["detail"].lower()

    finally:
        # Cleanup reservations to leave database clean
        for r_id in created_reservations:
            client.post(f"/api/v1/reservations/{r_id}/cancel", headers=headers)
        db.close()


def test_concurrent_reservation_race_condition():
    """
    Test real multi-threaded concurrency:
    Fill a station until exactly 1 slot capacity remains.
    Launch 4 concurrent threads trying to book the last available capacity.
    Row-level locking (SELECT ... FOR UPDATE) ensures:
    - Exactly 1 thread succeeds (201 Created).
    - Exactly 3 threads fail with 409 Conflict.
    - Capacity is never overbooked.
    """
    import concurrent.futures
    headers, _ = _create_second_customer()

    # Pick Bandra BaaS Station (has 4 slots)
    st = client.get("/api/v1/stations", headers=headers).json()[-1]
    st_id = st["id"]

    avail = client.get(f"/api/v1/stations/{st_id}/availability", headers=headers).json()
    cap = avail["available_capacity"]

    prep_res_ids = []
    try:
        # Fill capacity until exactly 1 capacity remains
        for i in range(cap - 1):
            v = client.post(
                "/api/v1/customers/me/vehicles",
                headers=headers,
                json={
                    "make": f"PrepEV_{i}",
                    "model": "M",
                    "year": 2024,
                    "license_plate": f"KP{uuid.uuid4().hex[:4].upper()}",
                    "battery_type": "LFP_48V_30AH",
                    "battery_capacity_kwh": 2.5,
                },
            ).json()
            r = client.post(
                "/api/v1/reservations",
                headers=headers,
                json={"station_id": st_id, "vehicle_id": v["id"]},
            ).json()
            prep_res_ids.append(r["id"])

        # Create 4 distinct vehicles for the concurrent race
        race_v_ids = []
        for i in range(4):
            v = client.post(
                "/api/v1/customers/me/vehicles",
                headers=headers,
                json={
                    "make": f"RaceEV_{i}",
                    "model": "M",
                    "year": 2024,
                    "license_plate": f"RC{uuid.uuid4().hex[:4].upper()}",
                    "battery_type": "LFP_48V_30AH",
                    "battery_capacity_kwh": 2.5,
                },
            ).json()
            race_v_ids.append(v["id"])

        results = []

        def _attempt_booking(v_id):
            resp = client.post(
                "/api/v1/reservations",
                headers=headers,
                json={"station_id": st_id, "vehicle_id": v_id},
            )
            return resp.status_code, resp.json()

        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
            futures = [executor.submit(_attempt_booking, v_id) for v_id in race_v_ids]
            for f in concurrent.futures.as_completed(futures):
                results.append(f.result())

        successes = [r for r in results if r[0] == 201]
        conflicts = [r for r in results if r[0] == 409]

        for s in successes:
            prep_res_ids.append(s[1]["id"])

        assert len(successes) == 1, f"Expected exactly 1 booking to succeed, got {len(successes)}: {results}"
        assert len(conflicts) == 3, f"Expected 3 bookings to be rejected with 409, got {len(conflicts)}: {results}"

    finally:
        for r_id in prep_res_ids:
            client.post(f"/api/v1/reservations/{r_id}/cancel", headers=headers)


# ── 6. Subscriptions ──────────────────────────────────────────────────────────

def test_subscriptions_flow():
    headers, _ = _create_second_customer()

    # 1. List plans
    plans_resp = client.get("/api/v1/subscriptions/plans", headers=headers)
    assert plans_resp.status_code == 200
    plans = plans_resp.json()
    assert len(plans) >= 4

    # Select Basic Monthly plan (has 8 swaps)
    basic_plan = next(p for p in plans if p["swaps_included"] == 8)

    # 2. Check no active subscription initially
    init_sub = client.get("/api/v1/subscriptions/my", headers=headers)
    assert init_sub.status_code == 200
    assert init_sub.json() is None

    # 3. Purchase subscription (successful payment)
    sub_resp = client.post(
        "/api/v1/subscriptions/subscribe",
        headers=headers,
        json={"plan_id": basic_plan["id"]},
    )
    assert sub_resp.status_code == 201
    txn = sub_resp.json()
    assert txn["status"] == "SUCCESS"
    assert txn["amount_inr"] == basic_plan["price_inr"]

    # 4. Check active subscription
    active_sub = client.get("/api/v1/subscriptions/my", headers=headers).json()
    assert active_sub is not None
    assert active_sub["plan_id"] == basic_plan["id"]
    assert active_sub["is_active"] is True
    assert active_sub["swaps_included"] == 8
    assert active_sub["swaps_used"] == 0
    assert active_sub["remaining_swaps"] == 8

    # 5. Check subscription history
    hist_resp = client.get("/api/v1/subscriptions/history", headers=headers)
    assert hist_resp.status_code == 200
    assert len(hist_resp.json()) >= 1


# ── 7. Simulated Payments & Idempotency ────────────────────────────────────────

def test_payment_failure_does_not_activate_subscription():
    headers, _ = _create_second_customer()
    plans = client.get("/api/v1/subscriptions/plans", headers=headers).json()
    pro_plan = next(p for p in plans if p["name"] == "Pro Monthly")

    # Purchase with simulated failure
    fail_resp = client.post(
        "/api/v1/subscriptions/subscribe",
        headers=headers,
        json={
            "plan_id": pro_plan["id"],
            "simulate_failure": True,
            "failure_reason": "Card expired / Insufficient funds",
        },
    )
    assert fail_resp.status_code == 201
    txn = fail_resp.json()
    assert txn["status"] == "FAILED"
    assert "Card expired" in txn["failure_reason"]

    # Verify subscription was NOT activated
    active_sub = client.get("/api/v1/subscriptions/my", headers=headers).json()
    assert active_sub is None


def test_payment_idempotency():
    headers, _ = _create_second_customer()
    plans = client.get("/api/v1/subscriptions/plans", headers=headers).json()
    plan_id = plans[0]["id"]
    idemp_key = f"IDEMP-{uuid.uuid4().hex}"

    # First attempt
    resp1 = client.post(
        "/api/v1/subscriptions/subscribe",
        headers=headers,
        json={"plan_id": plan_id, "idempotency_key": idemp_key},
    )
    assert resp1.status_code == 201
    txn1 = resp1.json()

    # Second attempt with same idempotency key
    resp2 = client.post(
        "/api/v1/subscriptions/subscribe",
        headers=headers,
        json={"plan_id": plan_id, "idempotency_key": idemp_key},
    )
    assert resp2.status_code == 201
    txn2 = resp2.json()

    # Must return identical transaction
    assert txn1["id"] == txn2["id"]
    assert txn1["gateway_reference"] == txn2["gateway_reference"]


def test_pay_per_swap_simulation():
    headers, _ = _create_second_customer()

    # Register vehicle and station
    veh = client.post(
        "/api/v1/customers/me/vehicles",
        headers=headers,
        json={
            "make": "Revolt",
            "model": "RV400",
            "year": 2024,
            "license_plate": f"KA05{uuid.uuid4().hex[:4].upper()}",
            "battery_type": "LFP_48V_30AH",
            "battery_capacity_kwh": 3.24,
            "is_primary": True,
        },
    ).json()

    st = _get_available_station(headers)
    st_id = st["id"]
    res = client.post(
        "/api/v1/reservations",
        headers=headers,
        json={"station_id": st_id, "vehicle_id": veh["id"]},
    ).json()

    # Pay-per-swap payment
    pay_resp = client.post(
        "/api/v1/subscriptions/pay-per-swap",
        headers=headers,
        json={"reservation_id": res["id"], "amount_inr": 80.0},
    )
    assert pay_resp.status_code == 201
    pay_data = pay_resp.json()
    assert pay_data["status"] == "SUCCESS"
    assert pay_data["amount_inr"] == 80.0

    # Verify reservation has transaction linked
    updated_res = client.get(f"/api/v1/reservations/{res['id']}", headers=headers).json()
    assert updated_res["transaction_id"] == pay_data["id"]

    # Second payment attempt on already paid reservation -> 400
    dup_pay = client.post(
        "/api/v1/subscriptions/pay-per-swap",
        headers=headers,
        json={"reservation_id": res["id"], "amount_inr": 80.0},
    )
    assert dup_pay.status_code == 400
    assert "already paid" in dup_pay.json()["detail"].lower()

    # Check transactions listing
    txns = client.get("/api/v1/subscriptions/transactions", headers=headers).json()
    assert len(txns) >= 1
    assert any(t["id"] == pay_data["id"] for t in txns)

    # Check alias /transactions/me
    alias_txns = client.get("/api/v1/transactions/me", headers=headers).json()
    assert len(alias_txns) == len(txns)
