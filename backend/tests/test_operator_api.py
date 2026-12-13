"""
BaaS — Operator API Test Suite (Phase 2)
Tests RBAC, overview KPIs, rack bay controls, reservation check-in & swap execution,
walk-in swaps, battery commissioning, safety alert resolution, and simulator controls.
"""
import uuid
from datetime import datetime, timezone, timedelta

from fastapi.testclient import TestClient

from app.core.database import SessionLocal
from app.core.security import create_access_token, hash_password
from app.main import app
from app.models.battery import Battery, BatteryStatus
from app.models.reservation import Reservation, ReservationStatus
from app.models.safety import SafetyAlert
from app.models.station import SlotStatus, Station, StationSlot, StationStatus
from app.models.user import User, UserRole, Vehicle

client = TestClient(app)


def _operator_headers() -> dict[str, str]:
    db = SessionLocal()
    try:
        op = db.query(User).filter(User.email == "operator@baas.com").first()
        if not op:
            op = User(
                full_name="Vikram Patel",
                email="operator@baas.com",
                phone="+919800011223",
                hashed_password=hash_password("Operator@1234"),
                role=UserRole.OPERATOR,
                is_active=True,
                is_verified=True,
            )
            db.add(op)
            db.commit()
            db.refresh(op)
        token = create_access_token(subject=op.id, extra={"role": "OPERATOR"})
        return {"Authorization": f"Bearer {token}"}
    finally:
        db.close()


def _customer_headers() -> tuple[dict[str, str], int]:
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": "demo@baas.com", "password": "Demo@1234"},
    )
    assert resp.status_code == 200
    token = resp.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    me = client.get("/api/v1/auth/me", headers=headers).json()
    return headers, me["id"]


def test_operator_rbac_blocks_customer():
    cust_headers, _ = _customer_headers()
    resp = client.get("/api/v1/operator/overview", headers=cust_headers)
    assert resp.status_code == 403


def test_operator_overview_and_stations():
    headers = _operator_headers()
    ov = client.get("/api/v1/operator/overview", headers=headers)
    assert ov.status_code == 200
    data = ov.json()
    assert "rack_summary" in data
    assert "queue_summary" in data
    assert "battery_summary" in data
    assert "daily_swaps" in data

    sts = client.get("/api/v1/operator/stations", headers=headers)
    assert sts.status_code == 200
    stations = sts.json()
    assert len(stations) >= 1

    st_id = stations[0]["id"]
    rack = client.get(f"/api/v1/operator/stations/{st_id}/rack", headers=headers)
    assert rack.status_code == 200
    assert len(rack.json()["slots"]) == stations[0]["total_slots"]


def test_operator_station_status_toggle():
    headers = _operator_headers()
    stations = client.get("/api/v1/operator/stations", headers=headers).json()
    st = stations[0]
    original = st["status"]

    r1 = client.patch(
        f"/api/v1/operator/stations/{st['id']}/status",
        json={"status": "MAINTENANCE"},
        headers=headers,
    )
    assert r1.status_code == 200
    assert r1.json()["status"] == "MAINTENANCE"

    r2 = client.patch(
        f"/api/v1/operator/stations/{st['id']}/status",
        json={"status": original},
        headers=headers,
    )
    assert r2.status_code == 200
    assert r2.json()["status"] == original


def test_operator_reservation_checkin_and_swap():
    op_headers = _operator_headers()
    cust_headers, cust_id = _customer_headers()

    db = SessionLocal()
    try:
        station = db.query(Station).filter(Station.status == StationStatus.ACTIVE).order_by(Station.id.desc()).first()
        avail_slot = (
            db.query(StationSlot)
            .filter(StationSlot.station_id == station.id, StationSlot.status == SlotStatus.AVAILABLE)
            .order_by(StationSlot.slot_number.desc())
            .first()
        )
        vehicle = db.query(Vehicle).filter(Vehicle.owner_id == cust_id).first()
        assert station and avail_slot and vehicle

        # Ensure an isolated test reservation
        now = datetime.now(timezone.utc)
        res = Reservation(
            customer_id=cust_id,
            station_id=station.id,
            vehicle_id=vehicle.id,
            status=ReservationStatus.CONFIRMED,
            scheduled_time=now,
            expires_at=now + timedelta(hours=2),
            price_amount=0.0,
            currency="INR",
            notes="Operator integration test booking",
        )
        db.add(res)
        db.commit()
        db.refresh(res)
        res_id = res.id
        slot_id = avail_slot.id
    finally:
        db.close()

    # Check-in
    ci = client.post(f"/api/v1/operator/reservations/{res_id}/check-in", headers=op_headers)
    assert ci.status_code == 200
    assert ci.json()["status"] == "CHECKED_IN"

    # Complete swap
    sw = client.post(
        f"/api/v1/operator/reservations/{res_id}/complete-swap",
        json={"outgoing_slot_id": slot_id, "returned_battery_soc": 24.5},
        headers=op_headers,
    )
    assert sw.status_code == 200
    sw_data = sw.json()
    assert sw_data["reservation_id"] == res_id
    assert sw_data["battery_given_uid"] is not None

    # Verify swap appears in audit log
    swaps_resp = client.get("/api/v1/operator/swaps", headers=op_headers)
    assert swaps_resp.status_code == 200
    assert any(s["id"] == sw_data["swap_id"] for s in swaps_resp.json())


def test_operator_fault_injection_and_resolution():
    op_headers = _operator_headers()
    batteries = client.get("/api/v1/operator/batteries", headers=op_headers).json()
    candidate = next(
        (b for b in batteries if b["status"] in ("AVAILABLE", "CHARGING") and b["soh"] >= 75.0),
        None,
    )
    assert candidate is not None
    uid = candidate["battery_uid"]

    inj = client.post(
        "/api/v1/operator/simulator/inject-fault",
        json={"battery_uid": uid, "fault_type": "OVER_TEMPERATURE", "value": 69.0},
        headers=op_headers,
    )
    assert inj.status_code == 200
    assert inj.json()["faulty"] is True

    alerts = client.get("/api/v1/operator/alerts?active_only=true", headers=op_headers).json()
    target_alerts = [a for a in alerts if a["battery_uid"] == uid]
    assert len(target_alerts) >= 1

    # Resolve all active alerts for that battery to restore healthy state
    for al in target_alerts:
        res = client.post(f"/api/v1/operator/alerts/{al['id']}/resolve", headers=op_headers)
        assert res.status_code == 200
        assert res.json()["is_resolved"] is True

    # Trigger simulator tick
    tick = client.post("/api/v1/operator/simulator/tick", headers=op_headers)
    assert tick.status_code == 200
    assert tick.json()["updated_batteries"] >= 1


def test_operator_web_dashboard_served_and_ledgers():
    op_headers = _operator_headers()

    page = client.get("/operator/")
    assert page.status_code == 200
    assert "BaaS Software" in page.text

    for path in (
        "/api/v1/operator/swaps",
        "/api/v1/operator/charging-sessions",
        "/api/v1/operator/transactions",
        "/api/v1/operator/customers",
    ):
        resp = client.get(path, headers=op_headers)
        assert resp.status_code == 200
        assert isinstance(resp.json(), list)

    batteries = client.get("/api/v1/operator/batteries", headers=op_headers).json()
    assert len(batteries) >= 1
    detail = client.get(f"/api/v1/operator/batteries/{batteries[0]['id']}/detail", headers=op_headers)
    assert detail.status_code == 200
    assert "passport" in detail.json()
    assert "telemetry" in detail.json()


def test_sonitpur_stations_and_emergency_delivery_flow():
    op_headers = _operator_headers()
    cust_headers, _ = _customer_headers()

    stations = client.get("/api/v1/stations", headers=cust_headers).json()
    assert len(stations) >= 6
    assert any(s["state"] == "Assam" for s in stations)

    # Customer submits breakdown / disaster delivery request
    created = client.post(
        "/api/v1/service-requests",
        json={
            "request_type": "DISASTER_EMERGENCY",
            "location_address": "Tezpur University Gate, Napaam, Sonitpur",
            "notes": "Waterlogged road test",
        },
        headers=cust_headers,
    )
    assert created.status_code == 201
    req_id = created.json()["id"]
    assert created.json()["fee_inr"] == 0.0

    # Operator sees and dispatches it
    op_list = client.get("/api/v1/operator/service-requests", headers=op_headers).json()
    assert any(r["id"] == req_id for r in op_list)

    upd = client.patch(
        f"/api/v1/operator/service-requests/{req_id}/status",
        json={"status": "DISPATCHED"},
        headers=op_headers,
    )
    assert upd.status_code == 200
    assert upd.json()["status"] == "DISPATCHED"

    # Cleanup: mark delivered
    done = client.patch(
        f"/api/v1/operator/service-requests/{req_id}/status",
        json={"status": "DELIVERED"},
        headers=op_headers,
    )
    assert done.status_code == 200


def test_operator_creates_booking_visible_to_customer_and_cancel():
    op_headers = _operator_headers()
    cust_headers, cust_id = _customer_headers()

    stations = client.get("/api/v1/stations", headers=cust_headers).json()
    vehicles = client.get("/api/v1/customers/me/vehicles", headers=cust_headers).json()
    assert len(stations) >= 1 and len(vehicles) >= 1

    station_id = stations[-1]["id"]
    vehicle_id = vehicles[-1]["id"]

    # Operator creates a scheduled booking for the customer
    created = client.post(
        "/api/v1/operator/reservations",
        json={
            "station_id": station_id,
            "customer_id": cust_id,
            "vehicle_id": vehicle_id,
            "scheduled_offset_minutes": 30,
            "notes": "Booked from Operator Website",
        },
        headers=op_headers,
    )
    assert created.status_code == 201
    booking_id = created.json()["id"]

    # Customer immediately sees it in mobile reservations list
    cust_res = client.get("/api/v1/reservations", headers=cust_headers).json()
    assert any(r["id"] == booking_id and r["status"] == "CONFIRMED" for r in cust_res)

    # Customer cancels so demo vehicle remains clean for new bookings
    canc = client.post(f"/api/v1/reservations/{booking_id}/cancel", headers=cust_headers)
    assert canc.status_code == 200
    assert canc.json()["status"] == "CANCELLED"


def test_individual_station_operator_login_and_scoping():
    directory = client.get("/api/v1/auth/station-operators")
    assert directory.status_code == 200
    stations = directory.json()
    assert len(stations) >= 2
    target_id = stations[1]["id"]
    other_id = stations[0]["id"]

    bad = client.post(
        "/api/v1/auth/station-login",
        json={"station_id": target_id, "password": "WrongPassword123"},
    )
    assert bad.status_code == 401

    ok = client.post(
        "/api/v1/auth/station-login",
        json={"station_id": target_id, "password": "Operator@1234"},
    )
    assert ok.status_code == 200
    tok = ok.json()["access_token"]
    assert ok.json()["station"]["id"] == target_id
    headers = {"Authorization": f"Bearer {tok}"}

    me = client.get("/api/v1/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["assigned_station_id"] == target_id

    scoped = client.get("/api/v1/operator/stations", headers=headers)
    assert scoped.status_code == 200
    assert [s["id"] for s in scoped.json()] == [target_id]

    cross = client.get(f"/api/v1/operator/stations/{other_id}/rack", headers=headers)
    assert cross.status_code == 403




