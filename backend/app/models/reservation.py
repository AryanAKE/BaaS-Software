"""
BaaS — SQLAlchemy Models: Reservations and Swap History
A reservation reserves station capacity (not a specific battery).
The specific battery is assigned at operator check-in (Phase 2 workflow).
"""
import enum
from datetime import datetime

from sqlalchemy import (
    DateTime, Enum, Float, ForeignKey, Integer,
    String, Text, func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class ReservationStatus(str, enum.Enum):
    PENDING = "PENDING"           # Created, awaiting payment / confirmation
    CONFIRMED = "CONFIRMED"       # Paid / confirmed, capacity held
    CHECKED_IN = "CHECKED_IN"    # Customer arrived, operator processing (Phase 2)
    COMPLETED = "COMPLETED"       # Swap done
    CANCELLED = "CANCELLED"       # Cancelled by customer or system
    EXPIRED = "EXPIRED"           # Not checked in before expiry window


class Reservation(Base):
    __tablename__ = "reservations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    customer_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    station_id: Mapped[int] = mapped_column(
        ForeignKey("stations.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    vehicle_id: Mapped[int] = mapped_column(
        ForeignKey("vehicles.id", ondelete="RESTRICT"), nullable=False
    )

    status: Mapped[ReservationStatus] = mapped_column(
        Enum(ReservationStatus, name="reservation_status"),
        default=ReservationStatus.PENDING,
        nullable=False,
        index=True,
    )

    scheduled_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    # Pricing captured at booking time (not recalculated retroactively)
    price_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="INR", nullable=False)

    # Optional: linked transaction record
    transaction_id: Mapped[int | None] = mapped_column(
        ForeignKey("transactions.id", ondelete="SET NULL"), nullable=True
    )

    notes: Mapped[str | None] = mapped_column(Text)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    customer: Mapped["User"] = relationship("User", back_populates="reservations")
    station: Mapped["Station"] = relationship("Station", back_populates="reservations")
    vehicle: Mapped["Vehicle"] = relationship("Vehicle", back_populates="reservations")
    transaction: Mapped["Transaction | None"] = relationship("Transaction", foreign_keys=[transaction_id])
    swap_history: Mapped["SwapHistory | None"] = relationship("SwapHistory", back_populates="reservation", uselist=False)

    def __repr__(self) -> str:
        return f"<Reservation id={self.id} customer={self.customer_id} station={self.station_id} status={self.status}>"


class SwapHistory(Base):
    """
    Completed swap event record — the permanent history log per SRS Section 3.
    Created when a reservation completes (simulated in Phase 1).
    """
    __tablename__ = "swap_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    reservation_id: Mapped[int | None] = mapped_column(
        ForeignKey("reservations.id", ondelete="SET NULL"), nullable=True, index=True
    )
    customer_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    station_id: Mapped[int] = mapped_column(
        ForeignKey("stations.id", ondelete="RESTRICT"), nullable=False
    )

    # Battery exchanged — assigned at check-in (may be null if simulated/automated)
    battery_given_id: Mapped[int | None] = mapped_column(
        ForeignKey("batteries.id", ondelete="SET NULL"), nullable=True
    )
    battery_returned_id: Mapped[int | None] = mapped_column(
        ForeignKey("batteries.id", ondelete="SET NULL"), nullable=True
    )

    swap_started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    swap_completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    duration_seconds: Mapped[int | None] = mapped_column(Integer)

    # Snapshot at time of swap
    battery_given_soc: Mapped[float | None] = mapped_column(Float)
    battery_returned_soc: Mapped[float | None] = mapped_column(Float)

    amount_charged: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="INR", nullable=False)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    customer: Mapped["User"] = relationship("User", back_populates="swap_history")
    station: Mapped["Station"] = relationship("Station", back_populates="swap_history")
    reservation: Mapped["Reservation | None"] = relationship("Reservation", back_populates="swap_history")
    battery_given: Mapped["Battery | None"] = relationship(
        "Battery", back_populates="swap_history_given", foreign_keys=[battery_given_id]
    )
    battery_returned: Mapped["Battery | None"] = relationship(
        "Battery", back_populates="swap_history_returned", foreign_keys=[battery_returned_id]
    )

    def __repr__(self) -> str:
        return f"<SwapHistory id={self.id} customer={self.customer_id} station={self.station_id}>"
