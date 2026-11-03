"""
BaaS — SQLAlchemy Models: Battery (Passport) and Telemetry
The Battery Passport stores permanent identity and health data per SRS Section 3.
"""
import enum
from datetime import datetime

from sqlalchemy import (
    Boolean, DateTime, Enum, Float, ForeignKey,
    Integer, String, Text, func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class BatteryStatus(str, enum.Enum):
    AVAILABLE = "AVAILABLE"      # Charged, in a station slot, ready to swap
    CHARGING = "CHARGING"        # Currently being charged in a station slot
    IN_USE = "IN_USE"            # Deployed in a customer vehicle (post-swap)
    RESERVED = "RESERVED"        # Held for a pending reservation (capacity-level)
    FAULTY = "FAULTY"            # Safety system flagged this battery
    RETIRED = "RETIRED"          # Past end of useful life


class Battery(Base):
    """
    Battery Passport — permanent identity, health, and lifecycle data.
    Corresponds to the Battery entity in the UML diagram (Fig 2, Layer 3).
    """
    __tablename__ = "batteries"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    battery_uid: Mapped[str] = mapped_column(String(50), unique=True, nullable=False, index=True)  # e.g. BAT-001
    qr_code: Mapped[str] = mapped_column(String(200), unique=True, nullable=False)  # simulated QR payload
    manufacturer: Mapped[str] = mapped_column(String(150), nullable=False)
    model_name: Mapped[str] = mapped_column(String(150), nullable=False)
    battery_type: Mapped[str] = mapped_column(String(50), nullable=False)           # e.g. LFP_48V_30AH
    capacity_kwh: Mapped[float] = mapped_column(Float, nullable=False)
    nominal_voltage: Mapped[float] = mapped_column(Float, nullable=False)           # volts
    manufacture_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    warranty_expiry: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    # Live / dynamic health fields — updated by simulator
    soh: Mapped[float] = mapped_column(Float, default=100.0, nullable=False)        # State of Health %
    soc: Mapped[float] = mapped_column(Float, default=100.0, nullable=False)        # State of Charge %
    charge_cycles: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    status: Mapped[BatteryStatus] = mapped_column(
        Enum(BatteryStatus, name="battery_status"),
        default=BatteryStatus.AVAILABLE,
        nullable=False,
        index=True,
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)  # false = retired/removed

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    # Relationships
    current_slot: Mapped["StationSlot | None"] = relationship(
        "StationSlot", back_populates="battery", foreign_keys="StationSlot.battery_id", uselist=False
    )
    telemetry: Mapped[list["BatteryTelemetry"]] = relationship(
        "BatteryTelemetry", back_populates="battery", cascade="all, delete-orphan",
        order_by="BatteryTelemetry.recorded_at.desc()",
    )
    swap_history_given: Mapped[list["SwapHistory"]] = relationship(
        "SwapHistory", back_populates="battery_given", foreign_keys="SwapHistory.battery_given_id"
    )
    swap_history_returned: Mapped[list["SwapHistory"]] = relationship(
        "SwapHistory", back_populates="battery_returned", foreign_keys="SwapHistory.battery_returned_id"
    )
    safety_alerts: Mapped[list["SafetyAlert"]] = relationship("SafetyAlert", back_populates="battery")
    charging_sessions: Mapped[list["ChargingSession"]] = relationship("ChargingSession", back_populates="battery")

    def __repr__(self) -> str:
        return f"<Battery uid={self.battery_uid} soc={self.soc}% soh={self.soh}% status={self.status}>"


class BatteryTelemetry(Base):
    """
    Time-series telemetry records written by the simulator every tick.
    Corresponds to ESP32/BMS sensor data in Fig 2, Layer 5.
    """
    __tablename__ = "battery_telemetry"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    battery_id: Mapped[int] = mapped_column(
        ForeignKey("batteries.id", ondelete="CASCADE"), nullable=False, index=True
    )
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
    )

    soc: Mapped[float] = mapped_column(Float, nullable=False)            # %
    soh: Mapped[float] = mapped_column(Float, nullable=False)            # %
    voltage: Mapped[float] = mapped_column(Float, nullable=False)        # V
    current: Mapped[float] = mapped_column(Float, nullable=False)        # A (+ charging, - discharging)
    temperature: Mapped[float] = mapped_column(Float, nullable=False)    # °C
    power_kw: Mapped[float] = mapped_column(Float, nullable=False)       # kW
    is_charging: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    battery: Mapped["Battery"] = relationship("Battery", back_populates="telemetry")

    def __repr__(self) -> str:
        return f"<Telemetry battery={self.battery_id} soc={self.soc}% temp={self.temperature}°C at={self.recorded_at}>"
