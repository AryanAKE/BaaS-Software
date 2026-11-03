"""
BaaS — Customer & Vehicle Endpoints
GET/PATCH /customers/me            — Profile management
GET/POST  /customers/me/vehicles   — EV vehicle list & add
GET/PATCH/DELETE /customers/me/vehicles/{id}
"""
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field

from app.core.database import get_db
from app.api.v1.deps import get_current_user, require_customer
from app.models.user import User, Vehicle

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
    profile_picture_url: str | None
    is_verified: bool
    created_at: datetime
    model_config = {"from_attributes": True}


class VehicleCreate(BaseModel):
    make: str = Field(..., min_length=1, max_length=100)
    model: str = Field(..., min_length=1, max_length=100)
    year: int = Field(..., ge=2000, le=2030)
    license_plate: str = Field(..., min_length=1, max_length=20)
    battery_type: str = Field(..., description="e.g. LFP_48V_30AH")
    battery_capacity_kwh: float = Field(..., gt=0)
    is_primary: bool = False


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
    model_config = {"from_attributes": True}


# ── Profile endpoints ─────────────────────────────────────────────────────────

@router.get("/me", response_model=ProfileOut)
def get_profile(current_user: User = Depends(require_customer)):
    return current_user


@router.patch("/me", response_model=ProfileOut)
def update_profile(
    body: ProfileUpdate,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    if body.full_name is not None:
        current_user.full_name = body.full_name
    if body.phone is not None:
        # Check uniqueness
        existing = db.query(User).filter(User.phone == body.phone, User.id != current_user.id).first()
        if existing:
            raise HTTPException(status_code=400, detail="Phone already in use")
        current_user.phone = body.phone
    if body.profile_picture_url is not None:
        current_user.profile_picture_url = body.profile_picture_url

    db.commit()
    db.refresh(current_user)
    return current_user


# ── Vehicle endpoints ─────────────────────────────────────────────────────────

@router.get("/me/vehicles", response_model=list[VehicleOut])
def list_vehicles(current_user: User = Depends(require_customer), db: Session = Depends(get_db)):
    return db.query(Vehicle).filter(Vehicle.owner_id == current_user.id).all()


@router.post("/me/vehicles", response_model=VehicleOut, status_code=status.HTTP_201_CREATED)
def add_vehicle(
    body: VehicleCreate,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    # If new vehicle is primary, demote existing primary
    if body.is_primary:
        db.query(Vehicle).filter(
            Vehicle.owner_id == current_user.id, Vehicle.is_primary == True
        ).update({"is_primary": False})

    vehicle = Vehicle(owner_id=current_user.id, **body.model_dump())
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
    v = db.query(Vehicle).filter(Vehicle.id == vehicle_id, Vehicle.owner_id == current_user.id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    return v


@router.patch("/me/vehicles/{vehicle_id}", response_model=VehicleOut)
def update_vehicle(
    vehicle_id: int,
    body: VehicleCreate,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    v = db.query(Vehicle).filter(Vehicle.id == vehicle_id, Vehicle.owner_id == current_user.id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Vehicle not found")

    if body.is_primary:
        db.query(Vehicle).filter(
            Vehicle.owner_id == current_user.id, Vehicle.is_primary == True, Vehicle.id != vehicle_id
        ).update({"is_primary": False})

    for field, value in body.model_dump().items():
        setattr(v, field, value)

    db.commit()
    db.refresh(v)
    return v


@router.delete("/me/vehicles/{vehicle_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_vehicle(
    vehicle_id: int,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    v = db.query(Vehicle).filter(Vehicle.id == vehicle_id, Vehicle.owner_id == current_user.id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    db.delete(v)
    db.commit()
