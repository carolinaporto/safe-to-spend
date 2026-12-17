"""The budget plan: base currency, budget mode and its numbers, and the
monthly mode's savings movements (docs/MULTIUSER.md, phase M3).

Every amount is in the user's base currency.
"""

import datetime as dt

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend import clock
from backend.database import get_db
from backend.deps import require_auth
from backend.models.enums import BudgetMode
from backend.schemas.common import ApiModel, MoneyStr
from backend.schemas.plan import MoveToSavings, PlanOut, PlanUpdate, PotAddition
from backend.schemas.transaction import TransactionOut
from backend.services import monthly
from backend.services.plan import add_to_pot, plan_out, update_plan
from backend.services.runway import get_plan_config

router = APIRouter(
    prefix="/api/plan",
    tags=["plan"],
    dependencies=[Depends(require_auth)],
)


@router.get("", response_model=PlanOut)
def read_plan(db: Session = Depends(get_db)) -> PlanOut:
    config = get_plan_config(db)
    out = plan_out(db, config)
    db.commit()
    return out


@router.put("", response_model=PlanOut)
def write_plan(body: PlanUpdate, db: Session = Depends(get_db)) -> PlanOut:
    return plan_out(db, update_plan(db, body))


class MovedOut(ApiModel):
    transfer_id: int
    amount_out: MoneyStr
    currency_out: str
    amount_in: MoneyStr
    currency_in: str


def _moved(transfer) -> MovedOut:
    return MovedOut(
        transfer_id=transfer.id,
        amount_out=transfer.amount_out,
        currency_out=transfer.currency_out,
        amount_in=transfer.amount_in,
        currency_in=transfer.currency_in,
    )


@router.post("/savings", response_model=MovedOut, status_code=status.HTTP_201_CREATED)
def record_month_savings(
    body: MoveToSavings, db: Session = Depends(get_db)
) -> MovedOut:
    """Record the month's planned savings as a transfer into the savings
    account."""
    config = get_plan_config(db)
    return _moved(
        monthly.record_savings(db, config, body.from_account_id, body.month)
    )


@router.post("/sweep", response_model=MovedOut, status_code=status.HTTP_201_CREATED)
def sweep_month_leftover(
    body: MoveToSavings, db: Session = Depends(get_db)
) -> MovedOut:
    """Move a finished month's leftover into savings (sweep rule)."""
    config = get_plan_config(db)
    month = body.month or (clock.today(db).replace(day=1) - dt.timedelta(days=1))
    return _moved(
        monthly.sweep_leftover(db, config, body.from_account_id, month)
    )


@router.post(
    "/pot-additions",
    response_model=TransactionOut,
    status_code=status.HTTP_201_CREATED,
)
def add_money_to_pot(
    body: PotAddition, db: Session = Depends(get_db)
) -> TransactionOut:
    return TransactionOut.model_validate(add_to_pot(db, body))


# ------------------------------------------------------------- the month

class MonthOut(ApiModel):
    month: dt.date
    is_current: bool
    income: MoneyStr
    fixed_costs: MoneyStr
    savings: MoneyStr
    base_spendable: MoneyStr
    carry_in: MoneyStr
    spendable: MoneyStr
    spent: MoneyStr
    leftover: MoneyStr
    leftover_rule: str
    carry_out: MoneyStr
    savings_recorded: bool
    swept: MoneyStr | None
    sweep_pending: MoneyStr
    # The plan's first month, when it started after the 1st (counts in full).
    started_mid_month_on: dt.date | None


class SavingsPointOut(ApiModel):
    month: dt.date
    balance: MoneyStr


class MonthlyOut(ApiModel):
    base_currency: str
    current: MonthOut
    months: list[MonthOut]  # oldest first, current month last
    savings_account_id: int | None
    savings_account_ids: list[int]
    total_saved: MoneyStr
    savings_history: list[SavingsPointOut]


def _month(f: monthly.MonthFigures) -> MonthOut:
    return MonthOut(
        month=f.month,
        is_current=f.is_current,
        income=f.income_usd,
        fixed_costs=f.fixed_costs_usd,
        savings=f.savings_usd,
        base_spendable=f.base_spendable_usd,
        carry_in=f.carry_in_usd,
        spendable=f.spendable_usd,
        spent=f.spent_usd,
        leftover=f.leftover_usd,
        leftover_rule=f.leftover_rule,
        carry_out=f.carry_out_usd,
        savings_recorded=f.savings_recorded,
        swept=f.swept_usd,
        sweep_pending=f.sweep_pending_usd,
        started_mid_month_on=f.started_mid_month_on,
    )


@router.get("/month", response_model=MonthlyOut)
def monthly_summary(db: Session = Depends(get_db)) -> MonthlyOut:
    """The monthly mode's month: what's spendable, spent and left, the
    months before it, and the savings so far."""
    today = clock.today(db)
    config = get_plan_config(db)
    if config.mode != BudgetMode.monthly:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "only available in the monthly budget mode"
        )
    figures = monthly.month_figures(db, config, today)
    total, history = monthly.savings_history(db, config, today)
    db.commit()
    months = [_month(f) for f in figures]
    return MonthlyOut(
        base_currency=config.base_currency,
        current=months[-1],
        months=months,
        savings_account_id=config.savings_account_id,
        savings_account_ids=monthly.savings_account_ids(db, config),
        total_saved=total,
        savings_history=[
            SavingsPointOut(month=p.month, balance=p.balance_usd) for p in history
        ],
    )
