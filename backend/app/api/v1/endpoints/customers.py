"""
BaaS — Customer & Vehicle Endpoints
GET/PATCH        /customers/me            — Profile management
GET/POST         /customers/me/vehicles   — EV vehicle list & add
GET/PATCH/DELETE /customers/me/vehicles/{id} — Single EV vehicle management
"""
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field

from app.core.database import get_db
from app.api.v1.deps import require_customer
from app.models.user import User, Vehicle, UserRole
from app.models.reservation import Reservation, ReservationStatus

router = APIRouter()


# ── Schemas ───────────────────────────────────────────────────────────────────

class ProfileUpdate(BaseModel):
    full_name: str | None = Field(None, min_length=2, max_length=150)
    phone: str | None = Field(None, pattern=r"^\+?[0-9]{10,15}$")
    profile_picture_url: str | None = None


class ProfileOut(BaseModel):
    id: int
    email: str
    full_name: str
    phone: str | None
    role: UserRole
    is_active: bool
    is_verified: bool
    profile_picture_url: str | None
    created_at: datetime
    model_config = {"from_attributes": True}


class VehicleCreate(BaseModel):
    make: str = Field(..., min_length=1, max_length=100)
    model: str = Field(..., min_length=1, max_length=100)
    year: int = Field(2024, ge=1990, le=2035)
    license_plate: str = Field(..., min_length=1, max_length=20)
    battery_type: str = Field("LFP_48V_30AH", description="e.g. LFP_48V_30AH")
    battery_capacity_kwh: float = Field(2.9, gt=0)
    is_primary: bool = False


class VehicleUpdate(BaseModel):
    make: str | None = Field(None, min_length=1, max_length=100)
    model: str | None = Field(None, min_length=1, max_length=100)
    year: int | None = Field(None, ge=2000, le=2035)
    license_plate: str | None = Field(None, min_length=1, max_length=20)
    battery_type: str | None = None
    battery_capacity_kwh: float | None = Field(None, gt=0)
    is_primary: bool | None = None


class VehicleOut(BaseModel):
    id: int
    owner_id: int
    make: str
    model: str
    year: int
    license_plate: str
    battery_type: str
    battery_capacity_kwh: float
    is_primary: bool
    created_at: datetime
    updated_at: datetime
    model_config = {"from_attributes": True}


# ── Profile Endpoints ─────────────────────────────────────────────────────────

@router.get("/me", response_model=ProfileOut)
def get_profile(current_user: User = Depends(require_customer)):
    """Retrieve authenticated customer profile."""
    return current_user


@router.patch("/me", response_model=ProfileOut)
def update_profile(
    body: ProfileUpdate,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """Update customer profile information."""
    if body.full_name is not None:
        current_user.full_name = body.full_name.strip()
    if body.phone is not None:
        phone_cleaned = body.phone.strip()
        # Verify phone uniqueness
        existing = db.query(User).filter(User.phone == phone_cleaned, User.id != current_user.id).first()
        if existing:
            raise HTTPException(status_code=400, detail="Phone number is already in use by another account")
        current_user.phone = phone_cleaned
    if body.profile_picture_url is not None:
        current_user.profile_picture_url = body.profile_picture_url

    db.commit()
    db.refresh(current_user)
    return current_user


# ── Vehicle Endpoints ─────────────────────────────────────────────────────────

@router.get("/me/vehicles", response_model=list[VehicleOut])
def list_vehicles(
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """List all vehicles owned by the authenticated customer."""
    return (
        db.query(Vehicle)
        .filter(Vehicle.owner_id == current_user.id)
        .order_by(Vehicle.is_primary.desc(), Vehicle.created_at.desc())
        .all()
    )


@router.post("/me/vehicles", response_model=VehicleOut, status_code=status.HTTP_201_CREATED)
def add_vehicle(
    body: VehicleCreate,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """Register a new vehicle for the authenticated customer."""
    # Check duplicate license plate
    existing_plate = db.query(Vehicle).filter(
        Vehicle.license_plate == body.license_plate.strip().upper(),
        Vehicle.owner_id == current_user.id,
    ).first()
    if existing_plate:
        raise HTTPException(status_code=400, detail="You already have a vehicle registered with this license plate")

    # If first vehicle or is_primary requested, handle primary flag
    has_vehicles = db.query(Vehicle).filter(Vehicle.owner_id == current_user.id).count() > 0
    make_primary = body.is_primary or not has_vehicles

    if make_primary:
        db.query(Vehicle).filter(
            Vehicle.owner_id == current_user.id, Vehicle.is_primary == True
        ).update({"is_primary": False})

    vehicle = Vehicle(
        owner_id=current_user.id,
        make=body.make.strip(),
        model=body.model.strip(),
        year=body.year,
        license_plate=body.license_plate.strip().upper(),
        battery_type=body.battery_type.strip(),
        battery_capacity_kwh=body.battery_capacity_kwh,
        is_primary=make_primary,
    )
    db.add(vehicle)
    db.commit()
    db.refresh(vehicle)
    return vehicle


@router.get("/me/vehicles/{vehicle_id}", response_model=VehicleOut)
def get_vehicle(
    vehicle_id: int,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """View details of a specific vehicle owned by the customer."""
    v = db.query(Vehicle).filter(Vehicle.id == vehicle_id, Vehicle.owner_id == current_user.id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Vehicle not found or does not belong to you")
    return v


@router.patch("/me/vehicles/{vehicle_id}", response_model=VehicleOut)
def update_vehicle(
    vehicle_id: int,
    body: VehicleUpdate,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """Update details of an owned vehicle (supports partial updates)."""
    v = db.query(Vehicle).filter(Vehicle.id == vehicle_id, Vehicle.owner_id == current_user.id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Vehicle not found or does not belong to you")

    if body.license_plate is not None:
        plate = body.license_plate.strip().upper()
        existing = db.query(Vehicle).filter(
            Vehicle.license_plate == plate,
            Vehicle.owner_id == current_user.id,
            Vehicle.id != vehicle_id,
        ).first()
        if existing:
            raise HTTPException(status_code=400, detail="Another vehicle with this license plate already exists")
        v.license_plate = plate

    if body.is_primary is True:
        db.query(Vehicle).filter(
            Vehicle.owner_id == current_user.id, Vehicle.is_primary == True, Vehicle.id != vehicle_id
        ).update({"is_primary": False})
        v.is_primary = True
    elif body.is_primary is False:
        v.is_primary = False

    if body.make is not None:
        v.make = body.make.strip()
    if body.model is not None:
        v.model = body.model.strip()
    if body.year is not None:
        v.year = body.year
    if body.battery_type is not None:
        v.battery_type = body.battery_type.strip()
    if body.battery_capacity_kwh is not None:
        v.battery_capacity_kwh = body.battery_capacity_kwh

    db.commit()
    db.refresh(v)
    return v


@router.delete("/me/vehicles/{vehicle_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_vehicle(
    vehicle_id: int,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """Delete an owned vehicle. Safely cleans up associated past reservations."""
    v = db.query(Vehicle).filter(Vehicle.id == vehicle_id, Vehicle.owner_id == current_user.id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Vehicle not found or does not belong to you")

    # Check for active reservations that are currently ongoing
    active_res = db.query(Reservation).filter(
        Reservation.vehicle_id == vehicle_id,
        Reservation.status.in_([ReservationStatus.PENDING, ReservationStatus.CONFIRMED, ReservationStatus.CHECKED_IN]),
    ).first()
    if active_res:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot delete vehicle with active reservation #{active_res.id}. Please cancel or complete it first.",
        )

    # Detach or remove past / cancelled / expired reservations referencing this vehicle
    # so foreign key NOT NULL constraint doesn't raise IntegrityError on deletion
    from app.models.reservation import SwapHistory
    past_reservations = db.query(Reservation).filter(Reservation.vehicle_id == vehicle_id).all()
    for res in past_reservations:
        db.query(SwapHistory).filter(SwapHistory.reservation_id == res.id).update(
            {"reservation_id": None}, synchronize_session=False
        )
        db.delete(res)

    db.delete(v)
    db.commit()
