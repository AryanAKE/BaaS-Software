"""
BaaS — SQLAlchemy Models: Safety Alerts and Charging Sessions
Safety layer per Fig 2 (Layer 5): Temperature, Voltage, Current monitoring.
"""
import enum
from datetime import datetime

from sqlalchemy import (
    Boolean, DateTime, Enum, Float, ForeignKey,
    Integer, String, Text, func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class AlertSeverity(str, enum.Enum):
    INFO = "INFO"
    WARNING = "WARNING"
    CRITICAL = "CRITICAL"


class AlertType(str, enum.Enum):
    OVER_TEMPERATURE = "OVER_TEMPERATURE"
    OVER_VOLTAGE = "OVER_VOLTAGE"
    UNDER_VOLTAGE = "UNDER_VOLTAGE"
    OVER_CURRENT = "OVER_CURRENT"
    LOW_SOH = "LOW_SOH"
    CHARGING_FAULT = "CHARGING_FAULT"


class SafetyAlert(Base):
    __tablename__ = "safety_alerts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    battery_id: Mapped[int] = mapped_column(
        ForeignKey("batteries.id", ondelete="CASCADE"), nullable=False, index=True
    )
    alert_type: Mapped[AlertType] = mapped_column(
        Enum(AlertType, name="alert_type"), nullable=False
    )
    severity: Mapped[AlertSeverity] = mapped_column(
        Enum(AlertSeverity, name="alert_severity"), nullable=False
    )
    message: Mapped[str] = mapped_column(String(500), nullable=False)
    triggered_value: Mapped[float | None] = mapped_column(Float)   # e.g. 68.5 °C
    threshold_value: Mapped[float | None] = mapped_column(Float)   # e.g. 65.0 °C

    is_resolved: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
    )

    battery: Mapped["Battery"] = relationship("Battery", back_populates="safety_alerts")

    def __repr__(self) -> str:
        return f"<SafetyAlert id={self.id} battery={self.battery_id} type={self.alert_type} severity={self.severity}>"


class ChargingSession(Base):
    """
    Tracks a battery's charging session within a station slot.
    Written and updated by the battery simulator.
    """
    __tablename__ = "charging_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    battery_id: Mapped[int] = mapped_column(
        ForeignKey("batteries.id", ondelete="CASCADE"), nullable=False, index=True
    )
    station_id: Mapped[int] = mapped_column(
        ForeignKey("stations.id", ondelete="RESTRICT"), nullable=False
    )
    slot_id: Mapped[int] = mapped_column(
        ForeignKey("station_slots.id", ondelete="RESTRICT"), nullable=False
    )

    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    soc_start: Mapped[float] = mapped_column(Float, nullable=False)
    soc_end: Mapped[float | None] = mapped_column(Float)
    energy_delivered_kwh: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    is_completed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    battery: Mapped["Battery"] = relationship("Battery", back_populates="charging_sessions")

    def __repr__(self) -> str:
        return f"<ChargingSession id={self.id} battery={self.battery_id} soc_start={self.soc_start}% completed={self.is_completed}>"
