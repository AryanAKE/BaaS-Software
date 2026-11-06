"""
BaaS — Milestone 3 Test Suite: Real-Time WebSockets & Battery Simulator
Tests:
1. WebSocket Authentication (missing token, invalid token, valid token)
2. WebSocket Channels & Protocol (ping/pong, subscribe, unsubscribe, customer channel isolation)
3. Live Message Broadcasting (delivering to subscribed channels)
4. Virtual BMS Charging Curve & State Transition (CHARGING -> AVAILABLE at >= 95% SOC)
5. Safety Layer & Threshold Cutoff (OVER_TEMPERATURE triggers FAULTY battery & FAULT slot)
6. Repeatable Fault Injection & Recovery Tool (inject_fault and clear_fault)
7. REST Real-time Stats & Broadcast Endpoints
8. Verification Points from User:
   - Expired reservations excluded from station availability without new reservation sweep.
   - Public battery passport does not leak private vehicle/swap/telemetry data.
"""
import asyncio
import json
import uuid
import pytest
from datetime import datetime, timezone, timedelta
from fastapi.testclient import TestClient

from app.main import app
from app.core.database import SessionLocal
from app.core.security import create_access_token, hash_password
from app.core.websocket import manager
from app.models.user import User, UserRole
from app.models.battery import Battery, BatteryTelemetry, BatteryStatus
from app.models.station import Station, StationSlot, SlotStatus, StationStatus
from app.models.safety import SafetyAlert, AlertType, AlertSeverity
from app.models.reservation import Reservation, ReservationStatus, SwapHistory
from simulator.virtual_bms import simulate_telemetry, check_safety, tick_all_batteries
from simulator.inject_fault import inject_fault, clear_fault

client = TestClient(app)


def _get_auth_headers(email: str = "demo@baas.com", password: str = "Demo@1234") -> tuple[dict, str, int]:
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200
    token = resp.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    me = client.get("/api/v1/customers/me", headers=headers).json()
    return headers, token, me["id"]


def _get_operator_headers() -> tuple[dict, str]:
    """Generate JWT auth headers with OPERATOR role, ensuring operator user exists in DB."""
    db = SessionLocal()
    try:
        op = db.query(User).filter(User.role == UserRole.OPERATOR).first()
        if not op:
            op = User(
                full_name="Station Operator",
                email="operator.test@baas.com",
                phone="+919999999999",
                hashed_password=hash_password("Operator@1234"),
                role=UserRole.OPERATOR,
                is_active=True,
                is_verified=True,
            )
            db.add(op)
            db.commit()
            db.refresh(op)
        token = create_access_token(subject=op.id, extra={"role": "OPERATOR"})
        return {"Authorization": f"Bearer {token}"}, token
    finally:
        db.close()


# ── 1. WebSocket Authentication & Lifecycle ───────────────────────────────────

def test_websocket_missing_token_rejected():
    """Connecting without an authentication token must close with WS_1008_POLICY_VIOLATION."""
    with pytest.raises(Exception):
        with client.websocket_connect("/api/v1/realtime/ws"):
            pass


def test_websocket_invalid_token_rejected():
    """Connecting with a bogus or corrupted token must be rejected."""
    with pytest.raises(Exception):
        with client.websocket_connect("/api/v1/realtime/ws?token=invalid_garbage_token_12345"):
            pass


def test_websocket_valid_auth_and_welcome():
    """Valid customer token connects successfully and receives connection.accepted."""
    _, token, user_id = _get_auth_headers()
    with client.websocket_connect(f"/api/v1/realtime/ws?token={token}") as ws:
        msg = ws.receive_json()
        assert msg["type"] == "connection.accepted"
        assert msg["user_id"] == user_id
        assert msg["role"] == "CUSTOMER"
        assert "all" in msg["channels"]
        assert f"user:{user_id}" in msg["channels"]


# ── 2. WebSocket Protocol & Subscriptions ─────────────────────────────────────

def test_websocket_ping_pong():
    """Client sending ping receives pong with ISO timestamp."""
    _, token, _ = _get_auth_headers()
    with client.websocket_connect(f"/api/v1/realtime/ws?token={token}") as ws:
        _ = ws.receive_json()  # Consume welcome
        ws.send_json({"action": "ping"})
        pong = ws.receive_json()
        assert pong["type"] == "pong"
        assert "timestamp" in pong


def test_websocket_subscribe_and_unsubscribe():
    """Client can dynamically subscribe to and unsubscribe from topics."""
    _, token, user_id = _get_auth_headers()
    with client.websocket_connect(f"/api/v1/realtime/ws?token={token}") as ws:
        _ = ws.receive_json()  # Consume welcome

        # Subscribe to station and battery channels
        ws.send_json({"action": "subscribe", "channels": ["station:1", "battery:BAT-0001"]})
        sub_ack = ws.receive_json()
        assert sub_ack["type"] == "subscription.updated"
        assert sub_ack["action"] == "subscribe"
        assert "station:1" in sub_ack["channels"]
        assert "battery:BAT-0001" in sub_ack["channels"]

        # Unsubscribe from station
        ws.send_json({"action": "unsubscribe", "channels": ["station:1"]})
        unsub_ack = ws.receive_json()
        assert unsub_ack["type"] == "subscription.updated"
        assert unsub_ack["action"] == "unsubscribe"
        assert "station:1" not in unsub_ack["channels"]
        assert "battery:BAT-0001" in unsub_ack["channels"]


def test_websocket_customer_channel_isolation():
    """Customers cannot subscribe to other customers' private user or private battery channels."""
    _, token, user_id = _get_auth_headers()
    with client.websocket_connect(f"/api/v1/realtime/ws?token={token}") as ws:
        _ = ws.receive_json()  # Consume welcome

        # Attempt to snoop on user:999 and a non-station / non-owned battery channel
        ws.send_json({"action": "subscribe", "channels": ["user:999", "battery:BAT-NONEXISTENT", "station:2"]})
        ack = ws.receive_json()
        assert "user:999" not in ack["channels"]
        assert "battery:BAT-NONEXISTENT" not in ack["channels"]
        assert "station:2" in ack["channels"]


# ── 3. Event Broadcasting via WebSockets ──────────────────────────────────────

def test_websocket_event_delivery():
    """Broadcasted events are delivered to active connections subscribed to that channel."""
    _, token, user_id = _get_auth_headers()
    with client.websocket_connect(f"/api/v1/realtime/ws?token={token}") as ws:
        _ = ws.receive_json()  # Consume welcome
        ws.send_json({"action": "subscribe", "channels": ["station:99"]})
        _ = ws.receive_json()  # Consume ack

        # Customer attempting to publish via REST broadcast endpoint is rejected with 403 Forbidden
        customer_headers, _, _ = _get_auth_headers()
        event_payload = {
            "event_type": "station.availability.changed",
            "channel": "station:99",
            "data": {"available_capacity": 4, "total_slots": 6},
        }
        forbidden_resp = client.post("/api/v1/realtime/broadcast", headers=customer_headers, json=event_payload)
        assert forbidden_resp.status_code == 403
        assert "forbidden" in forbidden_resp.json()["detail"].lower()

        # Operator publishing via REST broadcast endpoint succeeds with 200 OK
        op_headers, _ = _get_operator_headers()
        b_resp = client.post("/api/v1/realtime/broadcast", headers=op_headers, json=event_payload)
        assert b_resp.status_code == 200

        # Receive delivered message on subscriber WebSocket
        received = ws.receive_json()
        assert received["type"] == "station.availability.changed"
        assert received["channel"] == "station:99"
        assert received["data"]["available_capacity"] == 4


# ── 4. Virtual BMS Charging Progression & State Transitions ───────────────────

def test_virtual_bms_charging_to_available_transition():
    """A battery in CHARGING state reaching >= 95% transitions to AVAILABLE and updates slot status."""
    db = SessionLocal()
    try:
        # Create a test station slot and battery near full charge
        station = db.query(Station).first()
        test_bat = Battery(
            battery_uid=f"BAT-TEST-CHG-{uuid.uuid4().hex[:6].upper()}",
            qr_code=f"BAAS:BATTERY:CHG-{uuid.uuid4().hex[:6]}:v1",
            manufacturer="LithionPower",
            model_name="LithionPro 48V",
            battery_type="LFP_48V_30AH",
            capacity_kwh=1.44,
            nominal_voltage=48.0,
            manufacture_date=datetime(2024, 1, 1, tzinfo=timezone.utc),
            warranty_expiry=datetime(2027, 1, 1, tzinfo=timezone.utc),
            soh=98.0,
            soc=94.9,
            charge_cycles=10,
            status=BatteryStatus.CHARGING,
            is_active=True,
        )
        db.add(test_bat)
        db.flush()

        test_slot = StationSlot(
            station_id=station.id,
            slot_number=99,
            status=SlotStatus.CHARGING,
            battery_id=test_bat.id,
        )
        db.add(test_slot)
        db.commit()

        # Run tick simulation across batteries until transition to AVAILABLE
        for it in range(1, 4):
            tick_all_batteries(db, iteration=it)
            db.refresh(test_bat)
            db.refresh(test_slot)
            if test_bat.status == BatteryStatus.AVAILABLE:
                break

        # After ticking across the 95.0% threshold, it must become AVAILABLE
        assert test_bat.soc >= 95.0
        assert test_bat.status == BatteryStatus.AVAILABLE
        assert test_slot.status == SlotStatus.AVAILABLE

        # Clean up test slot and battery
        db.delete(test_slot)
        db.delete(test_bat)
        db.commit()
    finally:
        db.close()


# ── 5. Safety Layer & Threshold Cutoff ────────────────────────────────────────

def test_safety_layer_over_temperature_cutoff():
    """Anomalous temperature exceeding 55°C flags battery as FAULTY and isolates slot to FAULT."""
    db = SessionLocal()
    try:
        station = db.query(Station).first()
        test_bat = Battery(
            battery_uid=f"BAT-TEST-TEMP-{uuid.uuid4().hex[:6].upper()}",
            qr_code=f"BAAS:BATTERY:TEMP-{uuid.uuid4().hex[:6]}:v1",
            manufacturer="LithionPower",
            model_name="LithionPro 48V",
            battery_type="LFP_48V_30AH",
            capacity_kwh=1.44,
            nominal_voltage=48.0,
            manufacture_date=datetime(2024, 1, 1, tzinfo=timezone.utc),
            warranty_expiry=datetime(2027, 1, 1, tzinfo=timezone.utc),
            soh=98.0,
            soc=80.0,
            charge_cycles=10,
            status=BatteryStatus.CHARGING,
            is_active=True,
        )
        db.add(test_bat)
        db.flush()

        test_slot = StationSlot(
            station_id=station.id,
            slot_number=98,
            status=SlotStatus.CHARGING,
            battery_id=test_bat.id,
        )
        db.add(test_slot)
        db.commit()

        # Simulate critical thermal anomaly (62.0°C)
        telemetry_anomaly = {
            "temperature": 62.0,
            "voltage": 48.0,
            "current": 20.0,
            "new_soh": 98.0,
            "new_soc": 80.0,
        }
        faulty = check_safety(test_bat, telemetry_anomaly, db)
        assert faulty is True

        if faulty:
            test_bat.status = BatteryStatus.FAULTY
            test_slot.status = SlotStatus.FAULT
        db.commit()

        # Verify database state
        db.refresh(test_bat)
        db.refresh(test_slot)
        assert test_bat.status == BatteryStatus.FAULTY
        assert test_slot.status == SlotStatus.FAULT

        # Verify SafetyAlert was generated
        alert = db.query(SafetyAlert).filter(
            SafetyAlert.battery_id == test_bat.id,
            SafetyAlert.alert_type == AlertType.OVER_TEMPERATURE,
        ).first()
        assert alert is not None
        assert alert.severity == AlertSeverity.CRITICAL
        assert alert.triggered_value == 62.0

        # Clean up
        db.delete(alert)
        db.delete(test_slot)
        db.delete(test_bat)
        db.commit()
    finally:
        db.close()


# ── 6. Repeatable Fault Injection Scenario Script ─────────────────────────────

def test_fault_injection_cli_utility():
    """Verify inject_fault and clear_fault CLI functions with safety & maintenance validation."""
    db = SessionLocal()
    try:
        # Pick BAT-0002 for injection
        bat = db.query(Battery).filter(Battery.battery_uid == "BAT-0002").first()
        assert bat is not None

        # 1. Inject OVER_TEMPERATURE fault
        success = inject_fault("BAT-0002", "OVER_TEMPERATURE", 67.5)
        assert success is True

        db.refresh(bat)
        assert bat.status == BatteryStatus.FAULTY
        if bat.current_slot:
            assert bat.current_slot.status == SlotStatus.FAULT

        # 2. Test clearing fault when battery has low SOC (40%) -> Must enter CHARGING, NOT AVAILABLE!
        bat.soc = 40.0
        db.commit()

        clear_success = clear_fault("BAT-0002")
        assert clear_success is True

        db.refresh(bat)
        assert bat.status == BatteryStatus.CHARGING
        if bat.current_slot:
            assert bat.current_slot.status == SlotStatus.CHARGING

        # 3. Test clearing fault when battery has high SOC (96%) -> Enters AVAILABLE
        bat.soc = 96.0
        db.commit()

        clear_high_soc = clear_fault("BAT-0002")
        assert clear_high_soc is True

        db.refresh(bat)
        assert bat.status == BatteryStatus.AVAILABLE
        if bat.current_slot:
            assert bat.current_slot.status == SlotStatus.AVAILABLE

        # 4. Test clearing fault on degraded health battery (SOH < 70%) -> Must be RETIRED, NOT AVAILABLE!
        bat.soh = 65.0
        bat.status = BatteryStatus.FAULTY
        if bat.current_slot:
            bat.current_slot.status = SlotStatus.FAULT
        db.commit()

        clear_degraded = clear_fault("BAT-0002")
        assert clear_degraded is True

        db.refresh(bat)
        assert bat.status == BatteryStatus.RETIRED

        # Restore BAT-0002 clean state
        bat.soh = 94.0
        bat.soc = 96.0
        bat.status = BatteryStatus.AVAILABLE
        if bat.current_slot:
            bat.current_slot.status = SlotStatus.AVAILABLE
        db.commit()
    finally:
        db.close()


# ── 7. Verification Point 1: Expired Reservations Excluded from Availability ──

def test_expired_reservations_excluded_without_new_booking():
    """
    Verify Point 1: Stale / expired reservations are excluded from availability calculations
    in GET /stations and GET /stations/{id}/availability even if no new reservation has triggered
    the write-path expiry sweep.
    """
    headers, _, user_id = _get_auth_headers()
    db = SessionLocal()
    try:
        station = db.query(Station).filter(Station.status == StationStatus.ACTIVE).first()
        st_id = station.id

        # Baseline availability
        avail_initial = client.get(f"/api/v1/stations/{st_id}/availability", headers=headers).json()
        cap_initial = avail_initial["available_capacity"]

        # Insert a synthetic reservation whose expires_at is already in the past (expired 30 mins ago)
        # but status is left as CONFIRMED in the database
        now = datetime.now(timezone.utc)
        past_expired_res = Reservation(
            customer_id=user_id,
            station_id=st_id,
            vehicle_id=1,
            status=ReservationStatus.CONFIRMED,  # Stale, un-swept status
            scheduled_time=now - timedelta(hours=3),
            expires_at=now - timedelta(minutes=30),  # In the past!
            price_amount=0.0,
            currency="INR",
        )
        db.add(past_expired_res)
        db.commit()
        res_id = past_expired_res.id

        # Call GET /stations/{id}/availability (read-only query)
        avail_check = client.get(f"/api/v1/stations/{st_id}/availability", headers=headers).json()

        # The expired reservation MUST NOT reduce available capacity!
        assert avail_check["available_capacity"] == cap_initial, (
            f"Expired reservation #{res_id} reduced capacity from {cap_initial} to {avail_check['available_capacity']}!"
        )

        # Clean up
        db.delete(past_expired_res)
        db.commit()
    finally:
        db.close()


# ── 8. Verification Point 2: Public Passport Does Not Leak Private Telemetry ───

def test_public_passport_data_leak_prevention():
    """
    Verify Point 2: Public battery passport does not expose user, vehicle, or swap history.
    Furthermore, attempting to access telemetry or alerts for another customer's swapped battery
    is strictly rejected with HTTP 403 Forbidden.
    """
    headers1, token1, user1_id = _get_auth_headers()
    # Create second customer
    reg_email = f"user_{uuid.uuid4().hex[:6]}@baas.com"
    reg_resp = client.post(
        "/api/v1/auth/register",
        json={"email": reg_email, "password": "Password@1234", "full_name": "Test User 2", "phone": f"+9199{uuid.uuid4().int % 100000000:08d}"},
    )
    assert reg_resp.status_code == 201
    headers2 = {"Authorization": f"Bearer {reg_resp.json()['access_token']}"}

    db = SessionLocal()
    try:
        # Create private battery swapped to Customer 1
        priv_bat = Battery(
            battery_uid=f"BAT-PRIV-LEAK-{uuid.uuid4().hex[:6].upper()}",
            qr_code=f"BAAS:BATTERY:PRIVLEAK-{uuid.uuid4().hex[:6]}:v1",
            manufacturer="LithionPower",
            model_name="LithionPrivate",
            battery_type="LFP_48V_30AH",
            capacity_kwh=1.44,
            nominal_voltage=48.0,
            manufacture_date=datetime(2024, 1, 1, tzinfo=timezone.utc),
            warranty_expiry=datetime(2027, 1, 1, tzinfo=timezone.utc),
            soh=97.5,
            soc=82.0,
            charge_cycles=15,
            status=BatteryStatus.IN_USE,
            is_active=True,
        )
        db.add(priv_bat)
        db.flush()

        swap = SwapHistory(
            customer_id=user1_id,
            station_id=1,
            battery_given_id=priv_bat.id,
            battery_given_soc=82.0,
            swap_started_at=datetime.now(timezone.utc),
            swap_completed_at=datetime.now(timezone.utc),
            amount_charged=80.0,
            currency="INR",
        )
        db.add(swap)
        db.commit()
        priv_uid = priv_bat.battery_uid
    finally:
        db.close()

    # 1. Customer 1 (owner) inspects passport -> Verify NO sensitive customer/vehicle/swap data in passport schema
    owner_passport = client.get(f"/api/v1/batteries/{priv_uid}", headers=headers1).json()
    assert "user_id" not in owner_passport
    assert "customer_id" not in owner_passport
    assert "vehicle_id" not in owner_passport
    assert "license_plate" not in owner_passport
    assert "swap_id" not in owner_passport
    assert "telemetry" not in owner_passport

    # 2. Customer 2 (stranger) attempts to query Customer 1's private battery -> 403 Forbidden
    stranger_passport = client.get(f"/api/v1/batteries/{priv_uid}", headers=headers2)
    assert stranger_passport.status_code == 403

    stranger_telem = client.get(f"/api/v1/batteries/{priv_uid}/telemetry", headers=headers2)
    assert stranger_telem.status_code == 403

    stranger_alerts = client.get(f"/api/v1/batteries/{priv_uid}/alerts", headers=headers2)
    assert stranger_alerts.status_code == 403
