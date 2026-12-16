import datetime as dt

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.deps import require_auth
from backend.schemas.common import MoneyStr
from backend.services.income import income_summary

router = APIRouter(
    prefix="/api/income", tags=["income"], dependencies=[Depends(require_auth)]
)


class IncomeEntry(BaseModel):
    id: int
    date: dt.date
    account_id: int
    category: str | None
    description: str | None
    amount: MoneyStr
    currency: str
    amount_base: MoneyStr
    adds_to_pot: bool


class CurrencyAmount(BaseModel):
    currency: str
    amount: MoneyStr  # in ``currency``
    amount_base: MoneyStr  # in the base currency


class Conversion(BaseModel):
    from_currency: str
    to_currency: str
    amount_out: MoneyStr
    amount_in: MoneyStr
    fx_cost: MoneyStr  # base currency
    count: int


class IncomeSummaryOut(BaseModel):
    """Currency-neutral: amounts are in ``base_currency`` unless a field
    says otherwise."""

    base_currency: str
    total_income: MoneyStr
    income_by_currency: list[CurrencyAmount]
    held: list[CurrencyAmount]
    conversions: list[Conversion]
    cumulative_fx_cost: MoneyStr
    entries: list[IncomeEntry]


@router.get("/summary", response_model=IncomeSummaryOut)
def summary(db: Session = Depends(get_db)) -> dict:
    return income_summary(db)
