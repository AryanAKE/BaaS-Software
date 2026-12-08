"""
BaaS — Models package init
Import all models here so Alembic autogenerate can detect them all.
"""
from app.models.user import User, Vehicle, RefreshToken, UserRole
from app.models.station import Station, StationSlot, StationStatus, SlotStatus
from app.models.battery import Battery, BatteryTelemetry, BatteryStatus
from app.models.reservation import Reservation, SwapHistory, ReservationStatus
from app.models.finance import SubscriptionPlan, UserSubscription, Transaction, BillingCycle, TransactionStatus, TransactionType
from app.models.safety import SafetyAlert, ChargingSession, AlertSeverity, AlertType
from app.models.service_request import ServiceRequest, DeliveryType, DeliveryStatus

__all__ = [
    "User", "Vehicle", "RefreshToken", "UserRole",
    "Station", "StationSlot", "StationStatus", "SlotStatus",
    "Battery", "BatteryTelemetry", "BatteryStatus",
    "Reservation", "SwapHistory", "ReservationStatus",
    "SubscriptionPlan", "UserSubscription", "Transaction",
    "BillingCycle", "TransactionStatus", "TransactionType",
    "SafetyAlert", "ChargingSession", "AlertSeverity", "AlertType",
    "ServiceRequest", "DeliveryType", "DeliveryStatus",
]
