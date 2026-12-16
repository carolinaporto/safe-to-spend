"""The budget plan (docs/MULTIUSER.md, phase M3).

Every amount here is in the user's base currency (``base_currency``).
"""

import datetime as dt
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, Field

from backend.models.enums import BudgetMode, Currency, LeftoverRule, PotSource
from backend.schemas.common import ApiModel, MoneyStr

_BlankIsZero = Annotated[
    MoneyStr,
    BeforeValidator(lambda v: "0" if v is None or str(v).strip() == "" else v),
]


class DatedCost(BaseModel):
    label: str = Field(min_length=1, max_length=120)
    amount: MoneyStr = Field(gt=0)
    due_date: dt.date


class MonthlyCost(BaseModel):
    label: str = Field(min_length=1, max_length=120)
    amount: MoneyStr = Field(gt=0)


class PotPlan(BaseModel):
    source: PotSource
    amount: MoneyStr | None
    start_date: dt.date
    end_date: dt.date
    emergency_reserve: MoneyStr
    committed_costs: list[DatedCost]


class MonthlyPlan(BaseModel):
    income: MoneyStr | None
    fixed_costs: list[MonthlyCost]
    savings_amount: MoneyStr
    savings_account_id: int | None
    leftover_rule: LeftoverRule
    start_month: dt.date | None
    started_on: dt.date | None = None


class PlanOut(ApiModel):
    configured: bool
    mode: BudgetMode | None
    base_currency: Currency
    base_currency_locked: bool
    base_currency_lock_reason: str | None
    pot: PotPlan
    monthly: MonthlyPlan


class PotPlanUpdate(BaseModel):
    source: PotSource | None = None
    amount: _BlankIsZero | None = Field(default=None, ge=0)
    start_date: dt.date | None = None
    end_date: dt.date | None = None
    emergency_reserve: _BlankIsZero | None = Field(default=None, ge=0)
    committed_costs: list[DatedCost] | None = None


class NewSavingsAccount(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    institution: str = Field(default="", max_length=120)
    currency: Currency | None = None  # default: the base currency


class MonthlyPlanUpdate(BaseModel):
    income: _BlankIsZero | None = Field(default=None, ge=0)
    fixed_costs: list[MonthlyCost] | None = None
    savings_amount: _BlankIsZero | None = Field(default=None, ge=0)
    savings_account_id: int | None = None
    # Creates an investment account and makes it the savings destination.
    new_savings_account: NewSavingsAccount | None = None
    leftover_rule: LeftoverRule | None = None


class PlanUpdate(BaseModel):
    base_currency: Currency | None = None
    # UI language; only used to name the starter categories of a new user.
    locale: Literal["pt-BR", "en"] = "pt-BR"
    mode: BudgetMode | None = None
    pot: PotPlanUpdate | None = None
    monthly: MonthlyPlanUpdate | None = None


class MoveToSavings(BaseModel):
    from_account_id: int
    month: dt.date | None = None  # any day of the month; default: this month


class PotAddition(BaseModel):
    account_id: int
    amount: MoneyStr = Field(gt=0)
    date: dt.date = Field(default_factory=dt.date.today)
    description: str = Field(default="", max_length=200)
    category_id: int | None = None
