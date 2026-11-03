"""
BaaS — SQLAlchemy Models: Swap Stations and Battery Slots
Stations are independently managed; slots hold physical battery positions in a rack.
Phase 2: operator assignment columns are nullable and preserved.
"""
import enum
from datetime import datetime

from sqlalchemy import (
    Boolean, DateTime, Enum, Float, ForeignKey,
    Integer, String, Text, func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class StationStatus(str, enum.Enum):
    ACTIVE = "ACTIVE"
    MAINTENANCE = "MAINTENANCE"
    OFFLINE = "OFFLINE"


class SlotStatus(str, enum.Enum):
    AVAILABLE = "AVAILABLE"       # Charged battery present, ready to swap
    CHARGING = "CHARGING"         # Battery currently charging in slot
    RESERVED = "RESERVED"         # Capacity held by a reservation
    EMPTY = "EMPTY"               # No battery physically present
    FAULT = "FAULT"               # Battery/slot fault flagged by safety layer


class Station(Base):
    __tablename__ = "stations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    address: Mapped[str] = mapped_column(String(300), nullable=False)
    city: Mapped[str] = mapped_column(String(100), nullable=False)
    state: Mapped[str] = mapped_column(String(100), nullable=False)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    status: Mapped[StationStatus] = mapped_column(
        Enum(StationStatus, name="station_status"),
        default=StationStatus.ACTIVE,
        nullable=False,
    )
    total_slots: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    supported_battery_types: Mapped[str] = mapped_column(
        String(500), nullable=False, default=""
    )  # comma-separated: "LFP_48V_30AH,LFP_48V_20AH"
    image_url: Mapped[str | None] = mapped_column(String(500))

    # Phase 2 compatibility — assigned operator (nullable)
    operator_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    slots: Mapped[list["StationSlot"]] = relationship("StationSlot", back_populates="station", cascade="all, delete-orphan")
    reservations: Mapped[list["Reservation"]] = relationship("Reservation", back_populates="station")
    swap_history: Mapped[list["SwapHistory"]] = relationship("SwapHistory", back_populates="station")

    def __repr__(self) -> str:
        return f"<Station id={self.id} name={self.name} city={self.city}>"


class StationSlot(Base):
    __tablename__ = "station_slots"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    station_id: Mapped[int] = mapped_column(
        ForeignKey("stations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    slot_number: Mapped[int] = mapped_column(Integer, nullable=False)  # 1-based slot index in rack
    status: Mapped[SlotStatus] = mapped_column(
        Enum(SlotStatus, name="slot_status"), default=SlotStatus.EMPTY, nullable=False
    )
    battery_id: Mapped[int | None] = mapped_column(
        ForeignKey("batteries.id", ondelete="SET NULL"), nullable=True, index=True
    )
    last_updated: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    station: Mapped["Station"] = relationship("Station", back_populates="slots")
    battery: Mapped["Battery | None"] = relationship("Battery", back_populates="current_slot", foreign_keys=[battery_id])

    def __repr__(self) -> str:
        return f"<StationSlot id={self.id} station={self.station_id} slot={self.slot_number} status={self.status}>"
