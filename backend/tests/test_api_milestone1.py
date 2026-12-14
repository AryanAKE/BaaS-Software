"""
BaaS — Integration API Tests
Tests auth, vehicle management, station discovery, and plans against the real database.
"""
import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_check():
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert "version" in data


def test_demo_login_and_auth():
    # Login with seeded demo user
    response = client.post(
        "/api/v1/auth/login",
        json={"email": "demo@baas.com", "password": "Demo@1234"},
    )
    assert response.status_code == 200
    tokens = response.json()
    assert "access_token" in tokens
    assert "refresh_token" in tokens
    assert tokens["token_type"] == "bearer"

    token = tokens["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Verify /auth/me
    me_resp = client.get("/api/v1/auth/me", headers=headers)
    assert me_resp.status_code == 200
    user_data = me_resp.json()
    assert user_data["email"] == "demo@baas.com"
    assert user_data["role"] == "CUSTOMER"

    # Verify vehicle exists
    veh_resp = client.get("/api/v1/customers/me/vehicles", headers=headers)
    assert veh_resp.status_code == 200
    vehicles = veh_resp.json()
    assert len(vehicles) >= 1
    assert vehicles[0]["make"] in ("Ather", "Hyundai")
    assert len(vehicles[0]["model"]) > 0

    # Verify stations with dynamic database availability
    st_resp = client.get("/api/v1/stations", headers=headers)
    assert st_resp.status_code == 200
    stations = st_resp.json()
    assert len(stations) == 6
    for s in stations:
        assert "available_batteries" in s
        assert "charging_batteries" in s
        assert s["total_slots"] > 0

    # Verify subscription plans
    plan_resp = client.get("/api/v1/subscriptions/plans", headers=headers)
    assert plan_resp.status_code == 200
    plans = plan_resp.json()
    assert len(plans) == 4


def test_invalid_login():
    response = client.post(
        "/api/v1/auth/login",
        json={"email": "demo@baas.com", "password": "WrongPassword"},
    )
    assert response.status_code == 401
