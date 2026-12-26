from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.deps import deny_in_demo, require_auth
from backend.models.transfer import Transfer
from backend.schemas.transfer import (
    TransferCreate,
    TransferOut,
    TransferSummary,
)
from backend.services import own_transfer_backfill
from backend.services.monthly import savings_move_of
from backend.services.transfers import (
    TransferInput,
    create_transfer,
    delete_transfer,
    summary,
    update_transfer,
)

router = APIRouter(
    prefix="/api/transfers", tags=["transfers"], dependencies=[Depends(require_auth)]
)


def _to_input(body: TransferCreate) -> TransferInput:
    return TransferInput(
        date=body.date,
        from_account_id=body.from_account_id,
        to_account_id=body.to_account_id,
        amount_out=body.amount_out,
        amount_in=body.amount_in,
        currency_out=body.currency_out,
        currency_in=body.currency_in,
        explicit_fee=body.explicit_fee,
        explicit_fee_currency=body.explicit_fee_currency,
        market_rate=body.market_rate,
        provider=body.provider,
        notes=body.notes,
    )


@router.get("", response_model=list[TransferOut])
def list_transfers(db: Session = Depends(get_db)) -> list[Transfer]:
    return list(
        db.execute(select(Transfer).order_by(Transfer.date.desc(), Transfer.id.desc()))
        .scalars()
    )


@router.get("/summary", response_model=TransferSummary)
def transfer_summary(db: Session = Depends(get_db)) -> dict:
    return summary(db)


@router.get("/own-candidates")
def own_candidates(db: Session = Depends(get_db)) -> dict[str, int]:
    """How many imported rows still waiting for a category look like money
    between the user's own accounts."""
    return {"count": len(own_transfer_backfill.candidates(db))}


@router.post("/adopt-own", dependencies=[Depends(deny_in_demo)])
def adopt_own(db: Session = Depends(get_db)) -> dict[str, int]:
    """Mark those rows as transfers (neither income nor spending)."""
    converted, paired = own_transfer_backfill.adopt(db)
    return {"converted": converted, "paired": paired}


@router.post(
    "",
    response_model=TransferOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(deny_in_demo)],
)
def create(body: TransferCreate, db: Session = Depends(get_db)) -> Transfer:
    return create_transfer(db, _to_input(body))


@router.patch(
    "/{transfer_id}",
    response_model=TransferOut,
    dependencies=[Depends(deny_in_demo)],
)
def update(
    transfer_id: int, body: TransferCreate, db: Session = Depends(get_db)
) -> Transfer:
    transfer = db.get(Transfer, transfer_id)
    if transfer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "transfer not found")
    recorded = savings_move_of(db, transfer.id)
    if recorded:
        # Editing rebuilds the transfer under a new id, which would lose the
        # month's "already moved" mark and let it be recorded twice.
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"This transfer records {recorded}. To change it, delete it and "
            "move the money again from Home.",
        )
    return update_transfer(db, transfer, _to_input(body))


@router.delete(
    "/{transfer_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(deny_in_demo)],
)
def delete(transfer_id: int, db: Session = Depends(get_db)) -> None:
    transfer = db.get(Transfer, transfer_id)
    if transfer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "transfer not found")
    delete_transfer(db, transfer)
