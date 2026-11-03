"""
BaaS — Milestone 1 Verification Tests
Tests: environment, model imports, security functions, DB connectivity.
"""
import pytest
import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))


def test_python_imports():
    """Verify all core packages can be imported."""
    import fastapi
    import sqlalchemy
    import alembic
    import pydantic
    import jwt
    import argon2
    assert True


def test_security_hash_and_verify():
    """Test Argon2 password hashing and verification."""
    from app.core.security import hash_password, verify_password
    plain = "TestPassword@123"
    hashed = hash_password(plain)
    assert hashed != plain
    assert verify_password(plain, hashed)
    assert not verify_password("WrongPassword", hashed)


def test_jwt_tokens():
    """Test JWT access and refresh token creation/decoding."""
    from app.core.security import create_access_token, create_refresh_token, decode_token
    access = create_access_token(42, {"role": "CUSTOMER"})
    payload = decode_token(access)
    assert payload["sub"] == "42"
    assert payload["type"] == "access"
    assert payload["role"] == "CUSTOMER"

    refresh = create_refresh_token(42)
    r_payload = decode_token(refresh)
    assert r_payload["type"] == "refresh"


def test_settings_loaded():
    """Verify settings load without errors."""
    from app.core.config import settings
    assert settings.APP_NAME == "BaaS Management Platform"
    assert settings.ALGORITHM == "HS256"


def test_database_engine_creates():
    """Verify SQLAlchemy engine can be created (does not require active DB connection)."""
    from app.core.database import engine
    assert engine is not None


def test_all_models_import():
    """Verify all SQLAlchemy models import without circular dependency errors."""
    from app.models import (
        User, Vehicle, RefreshToken,
        Station, StationSlot,
        Battery, BatteryTelemetry,
        Reservation, SwapHistory,
        SubscriptionPlan, UserSubscription, Transaction,
        SafetyAlert, ChargingSession,
    )
    assert User.__tablename__ == "users"
    assert Battery.__tablename__ == "batteries"
    assert Station.__tablename__ == "stations"
    assert Reservation.__tablename__ == "reservations"
    assert SubscriptionPlan.__tablename__ == "subscription_plans"


def test_fastapi_app_creates():
    """Verify FastAPI app factory runs without errors."""
    from app.main import create_app
    app = create_app()
    assert app.title == "BaaS Management Platform"
