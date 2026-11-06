"""
BaaS — Transaction Endpoints (SRS Appendix B)
GET /transactions/me — List customer's own transaction records
"""
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.api.v1.deps import require_customer
from app.models.user import User
from app.models.finance import Transaction
from app.api.v1.endpoints.subscriptions import TransactionOut

router = APIRouter()


@router.get("/me", response_model=list[TransactionOut])
def get_my_transactions(
    current_user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    """Retrieve all simulated transaction records for the authenticated customer."""
    return (
        db.query(Transaction)
        .filter(Transaction.user_id == current_user.id)
        .order_by(Transaction.created_at.desc())
        .all()
    )
