"""Reading and changing a user's budget plan (docs/MULTIUSER.md, phase M3):
base currency, budget mode and that mode's numbers.

Base currency: every stored base-currency amount (``*_usd`` columns) was
converted on its own date's rate when it was written. Re-converting them on
a currency change would need a rate for every past date and would silently
re-price amounts the user typed (budgets, shares, the plan). So the base
currency can change freely during setup and is **locked once the user has
recorded transactions or budgets**.
"""

import datetime as dt

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend import clock
from backend.models.account import Account
from backend.models.budget import Budget
from backend.models.category import Category
from backend.models.enums import (
    AccountKind,
    BudgetMode,
    CategoryNature,
    Currency,
    PotSource,
    TransactionDirection,
    TransactionKind,
)
from backend.models.plan_config import PlanConfig
from backend.models.transaction import Transaction
from backend.money import ZERO, money
from backend.schemas.plan import (
    DatedCost,
    MonthlyCost,
    MonthlyPlan,
    PlanOut,
    PlanUpdate,
    PotAddition,
    PotPlan,
)
from backend.services.dates import month_start
from backend.services.fx import convert_to_base, forget_base_currency
from backend.services.runway import get_plan_config

# A starting set for a new user with no categories yet, in her UI language.
# "fixed" bills come off the top of the month in the monthly mode.
DEFAULT_CATEGORIES_PT: dict[CategoryNature, list[str]] = {
    CategoryNature.fixed: ["Aluguel", "Contas da casa", "Assinaturas", "Seguros"],
    CategoryNature.essential: ["Mercado", "Transporte", "Saúde", "Celular e internet"],
    CategoryNature.discretionary: [
        "Restaurantes",
        "Compras",
        "Lazer",
        "Viagens",
        "Presentes",
    ],
    CategoryNature.fee: ["Tarifas bancárias"],
    CategoryNature.income: ["Salário", "Outras entradas"],
}

DEFAULT_CATEGORIES: dict[CategoryNature, list[str]] = {
    CategoryNature.fixed: ["Rent", "Utilities", "Subscriptions", "Insurance"],
    CategoryNature.essential: ["Groceries", "Transport", "Health", "Phone & internet"],
    CategoryNature.discretionary: [
        "Eating out",
        "Shopping",
        "Fun",
        "Travel",
        "Gifts",
    ],
    CategoryNature.fee: ["Bank fees"],
    CategoryNature.income: ["Salary", "Other income"],
}

_UNUSABLE_FOR_SAVINGS = {AccountKind.external, AccountKind.credit_card}


def base_currency_lock_reason(db: Session) -> str | None:
    has_data = (
        db.execute(select(Transaction.id).limit(1)).first() is not None
        or db.execute(select(Budget.id).limit(1)).first() is not None
    )
    if not has_data:
        return None
    return (
        "Your base currency can't change once you've recorded transactions "
        "or budgets: their amounts were already converted on their own dates."
    )


def plan_out(db: Session, config: PlanConfig) -> PlanOut:
    reason = base_currency_lock_reason(db)
    return PlanOut(
        configured=config.mode is not None,
        mode=config.mode,
        base_currency=Currency(config.base_currency),
        base_currency_locked=reason is not None,
        base_currency_lock_reason=reason,
        pot=PotPlan(
            source=config.pot_source,
            amount=config.pot_amount_usd,
            start_date=config.academic_year_start,
            end_date=config.academic_year_end,
            emergency_reserve=config.emergency_reserve_usd,
            committed_costs=[
                DatedCost(
                    label=c.get("label", ""),
                    amount=c.get("amount_usd", "0"),
                    due_date=c["due_date"],
                )
                for c in config.committed_costs or []
                if c.get("due_date")
            ],
        ),
        monthly=MonthlyPlan(
            income=config.monthly_income_usd,
            fixed_costs=[
                MonthlyCost(label=c.get("label", ""), amount=c.get("amount_usd", "0"))
                for c in config.monthly_fixed_costs or []
            ],
            savings_amount=config.monthly_savings_usd,
            savings_account_id=config.savings_account_id,
            leftover_rule=config.leftover_rule,
            start_month=(
                month_start(config.monthly_start) if config.monthly_start else None
            ),
            started_on=config.monthly_start,
        ),
    )


def _unprocessable(detail: str) -> HTTPException:
    return HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail)


def ensure_default_categories(db: Session, locale: str = "pt-BR") -> None:
    if db.execute(select(Category.id).limit(1)).first() is not None:
        return
    starter = DEFAULT_CATEGORIES if locale == "en" else DEFAULT_CATEGORIES_PT
    for nature, names in starter.items():
        for name in names:
            db.add(Category(name=name, nature=nature))
    db.flush()


def _apply_pot(config: PlanConfig, data: dict) -> None:
    if "source" in data and data["source"] is not None:
        config.pot_source = data["source"]
    if "amount" in data:
        config.pot_amount_usd = data["amount"]
    if data.get("start_date") is not None:
        config.academic_year_start = data["start_date"]
    if data.get("end_date") is not None:
        config.academic_year_end = data["end_date"]
    if data.get("emergency_reserve") is not None:
        config.emergency_reserve_usd = data["emergency_reserve"]
    if data.get("committed_costs") is not None:
        config.committed_costs = [
            {
                "label": c["label"],
                "amount_usd": format(money(c["amount"]), "f"),
                "due_date": c["due_date"].isoformat(),
            }
            for c in data["committed_costs"]
        ]


def _apply_monthly(db: Session, config: PlanConfig, data: dict) -> None:
    if "income" in data:
        config.monthly_income_usd = data["income"]
    if data.get("fixed_costs") is not None:
        config.monthly_fixed_costs = [
            {"label": c["label"], "amount_usd": format(money(c["amount"]), "f")}
            for c in data["fixed_costs"]
        ]
    if data.get("savings_amount") is not None:
        config.monthly_savings_usd = data["savings_amount"]
    if data.get("leftover_rule") is not None:
        config.leftover_rule = data["leftover_rule"]
    if "savings_account_id" in data:
        account_id = data["savings_account_id"]
        if account_id is not None:
            account = db.get(Account, account_id)
            if account is None:
                raise _unprocessable("unknown savings account")
            if account.kind in _UNUSABLE_FOR_SAVINGS:
                raise _unprocessable(
                    "savings must go to one of your own accounts, not a card"
                )
        config.savings_account_id = account_id
    new_account = data.get("new_savings_account")
    if new_account:
        account = Account(
            name=new_account["name"],
            institution=new_account.get("institution") or "",
            kind=AccountKind.investment,
            currency=Currency(new_account.get("currency") or config.base_currency),
            opening_balance=ZERO,
            opening_date=clock.today(db),
        )
        db.add(account)
        db.flush()
        config.savings_account_id = account.id


def _validate(config: PlanConfig) -> None:
    if config.mode == BudgetMode.pot:
        if config.academic_year_end <= config.academic_year_start:
            raise _unprocessable("the end date must be after the start date")
        if config.pot_source == PotSource.amount and config.pot_amount_usd is None:
            raise _unprocessable("how much is in the pot?")
    elif config.mode == BudgetMode.monthly:
        if config.monthly_income_usd is None:
            raise _unprocessable("how much do you receive per month?")
        if money(config.monthly_savings_usd or ZERO) > 0 and (
            config.savings_account_id is None
        ):
            raise _unprocessable("choose the account your savings go to")


def update_plan(
    db: Session, body: PlanUpdate, today: dt.date | None = None
) -> PlanConfig:
    today = today or clock.today(db)
    config = get_plan_config(db)
    data = body.model_dump(exclude_unset=True)

    new_base = data.get("base_currency")
    if new_base is not None and new_base.value != config.base_currency:
        reason = base_currency_lock_reason(db)
        if reason:
            raise HTTPException(status.HTTP_409_CONFLICT, reason)
        config.base_currency = new_base.value
        forget_base_currency(db)

    previous_mode = config.mode
    if data.get("mode") is not None:
        config.mode = data["mode"]

    if body.pot is not None:
        _apply_pot(config, body.pot.model_dump(exclude_unset=True))
    if body.monthly is not None:
        _apply_monthly(db, config, body.monthly.model_dump(exclude_unset=True))

    _validate(config)

    if config.mode == BudgetMode.monthly and previous_mode != BudgetMode.monthly:
        # Rollover counts from the month the user (re)starts the monthly plan.
        config.monthly_start = today
    if config.mode is not None and previous_mode is None:
        ensure_default_categories(db, body.locale)
    db.flush()

    if config.mode == BudgetMode.monthly:
        # The current month follows the live plan.
        from backend.services.monthly import ensure_months

        ensure_months(db, config, today)
    db.commit()
    db.refresh(config)
    return config


def add_to_pot(db: Session, body: PotAddition) -> Transaction:
    """Money received mid-period, explicitly added to a stated-amount pot:
    an income transaction flagged ``adds_to_pot``."""
    config = get_plan_config(db)
    if config.mode != BudgetMode.pot or config.pot_source != PotSource.amount:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "adding to the pot is for a pot with a stated amount; with a pot "
            "made of your account balances, income already counts",
        )
    account = db.get(Account, body.account_id)
    if account is None:
        raise _unprocessable("unknown account_id")
    if account.kind == AccountKind.external:
        raise _unprocessable("add money into one of your own accounts")
    if body.category_id is not None and db.get(Category, body.category_id) is None:
        raise _unprocessable("unknown category_id")
    conversion = convert_to_base(db, body.amount, account.currency.value, body.date)
    txn = Transaction(
        date=body.date,
        account_id=account.id,
        direction=TransactionDirection.in_,
        kind=TransactionKind.income,
        amount=money(body.amount),
        currency=account.currency.value,
        fx_rate_to_usd=conversion.rate,
        amount_usd=conversion.amount_base,
        needs_review=conversion.stale,
        category_id=body.category_id,
        description=body.description or "Added to the pot",
        merchant_clean="Added to the pot",
        adds_to_pot=True,
    )
    db.add(txn)
    db.commit()
    db.refresh(txn)
    return txn
