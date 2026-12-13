"""
BaaS — Authentication Endpoints
POST /auth/register      — New customer registration
POST /auth/login         — Email/password login → access + refresh tokens
POST /auth/refresh       — Rotate refresh token → new access token
POST /auth/logout        — Revoke refresh token
GET  /auth/me            — Current user profile
"""
import hashlib
from datetime import datetime, timezone, timedelta

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from pydantic import BaseModel, EmailStr, Field

from app.core.database import get_db
from app.core.security import hash_password, verify_password, create_access_token, create_refresh_token, decode_token
from app.core.config import settings
from app.models.station import Station
from app.models.user import User, UserRole, RefreshToken
from app.api.v1.deps import get_current_user

import jwt

router = APIRouter()


# ── Schemas ───────────────────────────────────────────────────────────────────

class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    phone: str | None = Field(None, pattern=r"^\+?[0-9]{10,15}$")
    password: str = Field(..., min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class StationLoginRequest(BaseModel):
    station_id: int
    password: str


class RefreshRequest(BaseModel):
    refresh_token: str


class StationSummaryOut(BaseModel):
    id: int
    name: str
    city: str
    state: str
    status: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    station: StationSummaryOut | None = None


class UserOut(BaseModel):
    id: int
    email: str
    full_name: str
    phone: str | None
    role: UserRole
    is_active: bool
    is_verified: bool
    profile_picture_url: str | None
    created_at: datetime
    assigned_station_id: int | None = None
    assigned_station_name: str | None = None
    assigned_station_city: str | None = None

    model_config = {"from_attributes": True}


# ── Helpers ───────────────────────────────────────────────────────────────────

def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _store_refresh_token(db: Session, user_id: int, token: str) -> None:
    expires_at = datetime.now(timezone.utc) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    rt = RefreshToken(
        user_id=user_id,
        token_hash=_hash_token(token),
        expires_at=expires_at,
    )
    db.add(rt)
    db.commit()


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(body: RegisterRequest, db: Session = Depends(get_db)):
    """Register a new customer account."""
    if db.query(User).filter(User.email == body.email).first():
        raise HTTPException(status_code=400, detail="Email already registered")

    if body.phone and db.query(User).filter(User.phone == body.phone).first():
        raise HTTPException(status_code=400, detail="Phone number already registered")

    user = User(
        full_name=body.full_name,
        email=body.email,
        phone=body.phone,
        hashed_password=hash_password(body.password),
        role=UserRole.CUSTOMER,
        is_active=True,
        is_verified=False,  # Email verification deferred (out of scope for Phase 1 demo)
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    access_token = create_access_token(user.id, {"role": user.role.value})
    refresh_token = create_refresh_token(user.id)
    _store_refresh_token(db, user.id, refresh_token)

    return TokenResponse(access_token=access_token, refresh_token=refresh_token)


@router.get("/station-operators")
def list_station_operators(db: Session = Depends(get_db)):
    """Public station directory for the Operator Station Login selector."""
    stations = db.query(Station).order_by(Station.id.asc()).all()
    items = []
    for st in stations:
        op = db.get(User, st.operator_id) if st.operator_id else None
        items.append({
            "id": st.id,
            "name": st.name,
            "address": st.address,
            "city": st.city,
            "state": st.state,
            "status": st.status.value,
            "total_slots": st.total_slots,
            "operator_name": op.full_name if op else "Station Operator",
            "operator_email": op.email if op else "operator@baas.com",
        })
    return items


@router.post("/station-login", response_model=TokenResponse)
def station_login(body: StationLoginRequest, db: Session = Depends(get_db)):
    """Authenticate an individual EV station operator by selecting their station + password."""
    station = db.get(Station, body.station_id)
    if not station:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Selected station not found")

    operator_user = db.get(User, station.operator_id) if station.operator_id else None
    if not operator_user:
        operator_user = db.query(User).filter(User.role == UserRole.OPERATOR).first()

    if (
        not operator_user
        or operator_user.role not in (UserRole.OPERATOR, UserRole.ADMIN)
        or not verify_password(body.password, operator_user.hashed_password)
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid password for the selected station",
        )
    if not operator_user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Operator account disabled")

    access_token = create_access_token(
        operator_user.id,
        {"role": operator_user.role.value, "station_id": station.id},
    )
    refresh_token = create_refresh_token(operator_user.id)
    _store_refresh_token(db, operator_user.id, refresh_token)

    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        station=StationSummaryOut(
            id=station.id,
            name=station.name,
            city=station.city,
            state=station.state,
            status=station.status.value,
        ),
    )


@router.post("/login", response_model=TokenResponse)
def login(body: LoginRequest, db: Session = Depends(get_db)):
    """Authenticate with email and password."""
    user = db.query(User).filter(User.email == body.email).first()
    if not user or not verify_password(body.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account disabled")

    access_token = create_access_token(user.id, {"role": user.role.value})
    refresh_token = create_refresh_token(user.id)
    _store_refresh_token(db, user.id, refresh_token)

    return TokenResponse(access_token=access_token, refresh_token=refresh_token)


@router.get("/station-operators")
def list_station_operators(db: Session = Depends(get_db)):
    """Public station directory for the Operator Station Login selector."""
    stations = db.query(Station).order_by(Station.id.asc()).all()
    items = []
    for st in stations:
        op = db.get(User, st.operator_id) if st.operator_id else None
        items.append({
            "id": st.id,
            "name": st.name,
            "address": st.address,
            "city": st.city,
            "state": st.state,
            "status": st.status.value,
            "total_slots": st.total_slots,
            "operator_name": op.full_name if op else "Station Operator",
            "operator_email": op.email if op else "operator@baas.com",
        })
    return items


@router.post("/station-login", response_model=TokenResponse)
def station_login(body: StationLoginRequest, db: Session = Depends(get_db)):
    """Authenticate an individual EV station operator by selecting their station + password."""
    station = db.get(Station, body.station_id)
    if not station:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Selected station not found")

    operator_user = db.get(User, station.operator_id) if station.operator_id else None
    if not operator_user:
        operator_user = db.query(User).filter(User.role == UserRole.OPERATOR).first()

    if (
        not operator_user
        or operator_user.role not in (UserRole.OPERATOR, UserRole.ADMIN)
        or not verify_password(body.password, operator_user.hashed_password)
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid password for the selected station",
        )
    if not operator_user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Operator account disabled")

    access_token = create_access_token(
        operator_user.id,
        {"role": operator_user.role.value, "station_id": station.id},
    )
    refresh_token = create_refresh_token(operator_user.id)
    _store_refresh_token(db, operator_user.id, refresh_token)

    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        station=StationSummaryOut(
            id=station.id,
            name=station.name,
            city=station.city,
            state=station.state,
            status=station.status.value,
        ),
    )


@router.post("/refresh", response_model=TokenResponse)
def refresh_tokens(body: RefreshRequest, db: Session = Depends(get_db)):
    """Exchange a valid refresh token for a new token pair."""
    try:
        payload = decode_token(body.refresh_token)
        if payload.get("type") != "refresh":
            raise ValueError("Not a refresh token")
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, ValueError):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")

    token_hash = _hash_token(body.refresh_token)
    stored = db.query(RefreshToken).filter(
        RefreshToken.token_hash == token_hash,
        RefreshToken.user_id == user_id,
        RefreshToken.is_revoked == False,
    ).first()

    if not stored or stored.expires_at.replace(tzinfo=timezone.utc) < datetime.now(timezone.utc):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token expired or revoked")

    # Revoke old token
    stored.is_revoked = True
    db.commit()

    user = db.get(User, user_id)
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")

    owned_stations = db.query(Station).filter(Station.operator_id == user.id).order_by(Station.id.asc()).all()
    extra = {"role": user.role.value}
    if len(owned_stations) == 1:
        extra["station_id"] = owned_stations[0].id
    new_access = create_access_token(user.id, extra)
    new_refresh = create_refresh_token(user.id)
    _store_refresh_token(db, user.id, new_refresh)

    return TokenResponse(access_token=new_access, refresh_token=new_refresh)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(body: RefreshRequest, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Revoke the provided refresh token."""
    token_hash = _hash_token(body.refresh_token)
    stored = db.query(RefreshToken).filter(
        RefreshToken.token_hash == token_hash,
        RefreshToken.user_id == current_user.id,
    ).first()
    if stored:
        stored.is_revoked = True
        db.commit()


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Get the currently authenticated user's profile."""
    out = UserOut.model_validate(current_user)
    token_sid = getattr(current_user, "_token_station_id", None)
    station = db.get(Station, int(token_sid)) if token_sid else None
    if not station and current_user.role == UserRole.OPERATOR:
        owned = db.query(Station).filter(Station.operator_id == current_user.id).all()
        if len(owned) == 1:
            station = owned[0]
    if station:
        out.assigned_station_id = station.id
        out.assigned_station_name = station.name
        out.assigned_station_city = station.city
    return out
