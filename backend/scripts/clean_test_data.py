"""Clean lingering test reservations and second customer test data."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.database import SessionLocal
from app.models.reservation import Reservation, ReservationStatus

def clean():
    db = SessionLocal()
    updated = db.query(Reservation).filter(
        Reservation.status.in_([ReservationStatus.PENDING, ReservationStatus.CONFIRMED, ReservationStatus.CHECKED_IN])
    ).update({"status": ReservationStatus.CANCELLED}, synchronize_session=False)
    db.commit()
    print(f"Cancelled {updated} active reservations.")
    db.close()

if __name__ == "__main__":
    clean()
