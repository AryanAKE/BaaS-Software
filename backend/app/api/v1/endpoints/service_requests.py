"""
BaaS — Emergency & Disaster Battery Delivery Service Endpoints
POST /service-requests            — Request mobile charger / battery delivery (breakdown or disaster)
GET  /service-requests/my         — List customer's delivery requests
POST /service-requests/{id}/cancel — Cancel pending delivery request
"""
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.v1.deps import require_customer
from app.core.database import get_db
from app.core.websocket import emit_event
from app.models.service_request import DeliveryStatus, DeliveryType, ServiceRequest
from app.models.station import Station, StationStatus
from app.models.user import User, Vehicle

router = APIRouter()


class ServiceRequestCreate(BaseModel):
    vehicle_id: int | None = None
    station_id: int | None = None
    request_type: DeliveryType = DeliveryType.BREAKDOWN
    location_address: str = Field(..., min_length=3, max_length=300)
    latitude: float | None = None
    longitude: float | None = None
    contact_phone: str | None = Field(None, max_length=30)
    notes: str | None = Field(None, max_length=500)


class ServiceRequestOut(BaseModel):
    id: int
    customer_id: int
    vehicle_id: int | None
    vehicle_label: str | None = None
    station_id: int | None
    station_name: str | None = None
    request_type: DeliveryType
    status: DeliveryStatus
    location_address: str
    latitude: float | None
    longitude: float | None
    contact_phone: str | None
    notes: str | None
    estimated_eta_minutes: int
    fee_inr: float
    created_at: datetime
    model_config = {"from_attributes": True}


def _to_out(req: ServiceRequest) -> ServiceRequestOut:
    veh = req.vehicle
    st = req.station
    return ServiceRequestOut(
        id=req.id,
        customer_id=req.customer_id,
        vehicle_id=req.vehicle_id,
        vehicle_label=f"{veh.make} {veh.model} ({veh.license_plate})" if veh else None,
        station_id=req.station_id,
        station_name=st.name if st else None,
        request_type=req.request_type,
        status=req.status,
        location_address=req.location_address,
        latitude=req.latitude,
        longitude=req.longitude,
        contact_phone=req.contact_phone,
        notes=req.notes,
        estimated_eta_minutes=req.estimated_eta_minutes,
        fee_inr=req.fee_inr,
        created_at=req.created_at,
    )


@router.post("", response_model=ServiceRequestOut, status_code=status.HTTP_201_CREATED)
def create_service_request(
    body: ServiceRequestCreate,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """Create an emergency breakdown or disaster mobile battery delivery request."""
    vehicle = None
    if body.vehicle_id is not None:
        vehicle = db.query(Vehicle).filter(
            Vehicle.id == body.vehicle_id,
            Vehicle.owner_id == current_user.id,
        ).first()
        if not vehicle:
            raise HTTPException(status_code=404, detail="Vehicle not found")

    station = None
    if body.station_id is not None:
        station = db.get(Station, body.station_id)
    if not station:
        station = db.query(Station).filter(Station.status == StationStatus.ACTIVE).order_by(Station.name.asc()).first()

    # Disaster relief assistance is priority & zero dispatch fee
    fee_inr = 0.0 if body.request_type == DeliveryType.DISASTER_EMERGENCY else 149.0
    eta = 15 if body.request_type == DeliveryType.DISASTER_EMERGENCY else 22

    req = ServiceRequest(
        customer_id=current_user.id,
        vehicle_id=vehicle.id if vehicle else None,
        station_id=station.id if station else None,
        request_type=body.request_type,
        status=DeliveryStatus.PENDING,
        location_address=body.location_address.strip(),
        latitude=body.latitude,
        longitude=body.longitude,
        contact_phone=(body.contact_phone or current_user.phone),
        notes=body.notes.strip() if body.notes else None,
        estimated_eta_minutes=eta,
        fee_inr=fee_inr,
    )
    db.add(req)
    db.commit()
    db.refresh(req)

    emit_event(
        event_type="delivery.request.created",
        data={
            "request_id": req.id,
            "request_type": req.request_type.value,
            "customer_name": current_user.full_name,
            "location_address": req.location_address,
            "station_id": req.station_id,
        },
        channel="all",
    )

    return _to_out(req)


@router.get("/my", response_model=list[ServiceRequestOut])
def list_my_service_requests(
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """List customer's emergency delivery requests."""
    rows = (
        db.query(ServiceRequest)
        .filter(ServiceRequest.customer_id == current_user.id)
        .order_by(ServiceRequest.created_at.desc())
        .all()
    )
    return [_to_out(r) for r in rows]


@router.post("/{request_id}/cancel", response_model=ServiceRequestOut)
def cancel_service_request(
    request_id: int,
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    req = db.query(ServiceRequest).filter(
        ServiceRequest.id == request_id,
        ServiceRequest.customer_id == current_user.id,
    ).first()
    if not req:
        raise HTTPException(status_code=404, detail="Delivery request not found")
    if req.status != DeliveryStatus.PENDING:
        raise HTTPException(status_code=400, detail=f"Cannot cancel request in status {req.status.value}")
    req.status = DeliveryStatus.CANCELLED
    db.commit()
    db.refresh(req)
    return _to_out(req)
