"""The monthly budget mode (services/monthly.py): G = income − fixed costs −
savings, month boundaries, rollover vs sweep, frozen past months, savings
recorded as real transfers, and multi-currency."""

import datetime as dt
from decimal import Decimal

import pytest
from fastapi import HTTPException
from sqlalchemy.orm import Session

from backend.models.account import Account
from backend.models.category import Category
from backend.models.enums import (
    AccountKind,
    BudgetMode,
    CategoryNature,
    Currency,
    LeftoverRule,
    PersonRole,
    RecurringFrequency,
    TransactionDirection,
    TransactionKind,
)
from backend.models.expense_share import ExpenseShare
from backend.models.fx_rate import FxRate
from backend.models.person import Person
from backend.models.plan_config import PlanConfig
from backend.models.recurring_rule import RecurringRule
from backend.models.transaction import Transaction
from backend.models.transfer import Transfer
from backend.services.balances import account_balances
from backend.services.fx import forget_base_currency
from backend.services.monthly import (
    month_figures,
    record_savings,
    savings_history,
    sweep_leftover,
)
from backend.services.runway import compute_overview

JAN = dt.date(2026, 1, 1)


@pytest.fixture
def cats(db: Session) -> dict[str, Category]:
    out = {
        "groceries": Category(name="Groceries", nature=CategoryNature.essential),
        "fun": Category(name="Fun", nature=CategoryNature.discretionary),
        "rent": Category(name="Rent", nature=CategoryNature.fixed),
        "setup": Category(name="Furniture", nature=CategoryNature.setup),
    }
    db.add_all(out.values())
    db.flush()
    return out


def _account(db, name, kind=AccountKind.checking, currency=Currency.USD, opening="5000.00"):
    a = Account(
        name=name,
        kind=kind,
        currency=currency,
        opening_balance=Decimal(opening),
        opening_date=dt.date(2025, 12, 1),
    )
    db.add(a)
    db.flush()
    return a


@pytest.fixture
def checking(db: Session) -> Account:
    return _account(db, "Checking")


@pytest.fixture
def invest(db: Session) -> Account:
    return _account(db, "Investments", kind=AccountKind.investment, opening="0.00")


def _plan(
    db: Session,
    *,
    income="4000.00",
    fixed=(("Rent", "1500.00"), ("Internet", "100.00")),
    savings="400.00",
    rule=LeftoverRule.rollover,
    savings_account=None,
    base="USD",
    start=JAN,
) -> PlanConfig:
    cfg = PlanConfig(
        academic_year_start=JAN,
        academic_year_end=dt.date(2026, 12, 31),
        mode=BudgetMode.monthly,
        base_currency=base,
        monthly_income_usd=Decimal(income),
        monthly_fixed_costs=[{"label": lbl, "amount_usd": amt} for lbl, amt in fixed],
        monthly_savings_usd=Decimal(savings),
        savings_account_id=savings_account.id if savings_account else None,
        leftover_rule=rule,
        monthly_start=start,
    )
    db.add(cfg)
    db.flush()
    forget_base_currency(db)
    return cfg


def _spend(db, account, amount, on, category=None, currency="USD", base_amount=None, **kw):
    t = Transaction(
        date=on,
        account_id=account.id,
        direction=TransactionDirection.out,
        kind=TransactionKind.expense,
        amount=Decimal(amount),
        currency=currency,
        fx_rate_to_usd=Decimal("1"),
        amount_usd=Decimal(base_amount or amount),
        category_id=category.id if category else None,
        **kw,
    )
    db.add(t)
    db.flush()
    return t


def _by_month(db, cfg, today):
    return {f.month: f for f in month_figures(db, cfg, today)}


# --------------------------------------------------------------- the month

def test_g_is_income_minus_fixed_minus_savings_and_drives_the_pace(
    db: Session, checking, cats
) -> None:
    _plan(db)
    _spend(db, checking, "300.00", dt.date(2026, 1, 5), cats["fun"])
    # Fixed bills and recurring-rule bills come off the top: not spent from G.
    _spend(db, checking, "1500.00", dt.date(2026, 1, 1), cats["rent"])
    rule = RecurringRule(
        name="Internet",
        account_id=checking.id,
        amount=Decimal("100.00"),
        currency="USD",
        frequency=RecurringFrequency.monthly,
        start_date=JAN,
    )
    db.add(rule)
    db.flush()
    _spend(db, checking, "100.00", dt.date(2026, 1, 2), recurring_id=rule.id)
    # Setup purchases are ordinary spending in the monthly mode.
    _spend(db, checking, "50.00", dt.date(2026, 1, 8), cats["setup"])
    # Outside the month.
    _spend(db, checking, "999.00", dt.date(2025, 12, 31), cats["fun"])

    o = compute_overview(db, dt.date(2026, 1, 10))
    assert o.mode == "monthly"
    assert o.monthly_ceiling_usd == Decimal("2000.00")
    assert o.mtd_spend_usd == Decimal("350.00")
    assert o.remaining_month_usd == Decimal("1650.00")
    # 2000 / 31 = 64.516…
    assert o.daily_rate_usd == Decimal("64.52")
    # 2000 / 31 × 10 − 350 = 645.16 − 350
    assert o.daily_allowance_usd == Decimal("295.16")
    assert o.weekly_rate_usd == Decimal("451.61")
    assert o.days_remaining_in_month == 22
    # 350 / 10 × 31
    assert o.projected_month_end_spend_usd == Decimal("1085.00")
    assert o.traffic_light == "green"
    assert o.pot_usd is None


def test_month_boundaries(db: Session, checking, cats) -> None:
    cfg = _plan(db)
    _spend(db, checking, "10.00", dt.date(2026, 1, 1), cats["fun"])
    _spend(db, checking, "20.00", dt.date(2026, 1, 31), cats["fun"])
    _spend(db, checking, "40.00", dt.date(2026, 2, 1), cats["fun"])
    _spend(db, checking, "80.00", dt.date(2026, 2, 28), cats["fun"])
    months = _by_month(db, cfg, dt.date(2026, 2, 28))
    assert months[JAN].spent_usd == Decimal("30.00")
    assert months[dt.date(2026, 2, 1)].spent_usd == Decimal("120.00")
    assert months[dt.date(2026, 2, 1)].is_current
    # On the 1st, only the 1st counts.
    o = compute_overview(db, dt.date(2026, 2, 1))
    assert o.mtd_spend_usd == Decimal("40.00")
    assert o.days_remaining_in_month == 28


def test_future_dated_spending_in_the_current_month_is_not_counted_yet(
    db: Session, checking, cats
) -> None:
    cfg = _plan(db)
    _spend(db, checking, "10.00", dt.date(2026, 1, 3), cats["fun"])
    _spend(db, checking, "500.00", dt.date(2026, 1, 20), cats["fun"])
    assert _by_month(db, cfg, dt.date(2026, 1, 5))[JAN].spent_usd == Decimal("10.00")


@pytest.mark.parametrize(
    ("income", "expected_g", "light"),
    [("2000.00", "0.00", "warning"), ("1500.00", "-500.00", "warning")],
)
def test_zero_or_negative_g(db: Session, checking, income, expected_g, light) -> None:
    _plan(db, income=income)
    o = compute_overview(db, dt.date(2026, 1, 10))
    assert o.monthly_ceiling_usd == Decimal(expected_g)
    assert o.remaining_month_usd == Decimal(expected_g)
    assert o.traffic_light == light
    assert o.daily_allowance_usd <= 0


def test_zero_g_with_spending_is_danger(db: Session, checking, cats) -> None:
    _plan(db, income="2000.00")
    _spend(db, checking, "5.00", dt.date(2026, 1, 2), cats["fun"])
    o = compute_overview(db, dt.date(2026, 1, 10))
    assert o.traffic_light == "danger"
    assert o.remaining_month_usd == Decimal("-5.00")


# ---------------------------------------------------------------- leftovers

def test_rollover_carries_surplus_and_deficit(db: Session, checking, cats) -> None:
    cfg = _plan(db, rule=LeftoverRule.rollover)
    _spend(db, checking, "1500.00", dt.date(2026, 1, 15), cats["fun"])  # 500 left
    _spend(db, checking, "2700.00", dt.date(2026, 2, 10), cats["fun"])  # 2500 → −200
    months = _by_month(db, cfg, dt.date(2026, 3, 5))
    jan, feb, mar = (months[dt.date(2026, m, 1)] for m in (1, 2, 3))
    assert (jan.spendable_usd, jan.leftover_usd, jan.carry_out_usd) == (
        Decimal("2000.00"),
        Decimal("500.00"),
        Decimal("500.00"),
    )
    assert feb.carry_in_usd == Decimal("500.00")
    assert feb.spendable_usd == Decimal("2500.00")
    assert feb.leftover_usd == Decimal("-200.00")
    assert mar.carry_in_usd == Decimal("-200.00")
    assert mar.spendable_usd == Decimal("1800.00")
    assert jan.sweep_pending_usd == Decimal("0.00")
    assert compute_overview(db, dt.date(2026, 3, 5)).monthly_ceiling_usd == Decimal(
        "1800.00"
    )


def test_sweep_restarts_from_zero_and_records_the_move(
    db: Session, checking, invest, cats
) -> None:
    cfg = _plan(db, rule=LeftoverRule.sweep, savings_account=invest)
    _spend(db, checking, "1500.00", dt.date(2026, 1, 15), cats["fun"])  # 500 left
    today = dt.date(2026, 2, 3)
    months = _by_month(db, cfg, today)
    jan, feb = months[JAN], months[dt.date(2026, 2, 1)]
    assert jan.leftover_usd == Decimal("500.00")
    assert jan.carry_out_usd == Decimal("0.00")
    assert jan.sweep_pending_usd == Decimal("500.00")
    assert feb.carry_in_usd == Decimal("0.00")
    assert feb.spendable_usd == Decimal("2000.00")

    transfer = sweep_leftover(db, cfg, checking.id, JAN, today)
    assert transfer.amount_out == Decimal("500.00")
    assert transfer.to_account_id == invest.id
    jan = _by_month(db, cfg, today)[JAN]
    assert jan.sweep_pending_usd == Decimal("0.00")
    assert jan.swept_usd == Decimal("500.00")
    # A sweep is a transfer, never spending.
    assert _by_month(db, cfg, today)[dt.date(2026, 2, 1)].spent_usd == Decimal("0.00")

    total, _ = savings_history(db, cfg, today)
    assert total == Decimal("500.00")
    with pytest.raises(HTTPException) as again:
        sweep_leftover(db, cfg, checking.id, JAN, today)
    assert again.value.status_code == 409


def test_sweep_does_not_carry_a_deficit_and_has_nothing_to_move(
    db: Session, checking, invest, cats
) -> None:
    cfg = _plan(db, rule=LeftoverRule.sweep, savings_account=invest)
    _spend(db, checking, "2300.00", dt.date(2026, 1, 15), cats["fun"])  # −300
    today = dt.date(2026, 2, 3)
    months = _by_month(db, cfg, today)
    assert months[JAN].leftover_usd == Decimal("-300.00")
    assert months[JAN].sweep_pending_usd == Decimal("0.00")
    assert months[dt.date(2026, 2, 1)].spendable_usd == Decimal("2000.00")
    with pytest.raises(HTTPException) as nothing:
        sweep_leftover(db, cfg, checking.id, JAN, today)
    assert nothing.value.status_code == 422


def test_the_current_month_cannot_be_swept(db: Session, checking, invest) -> None:
    cfg = _plan(db, rule=LeftoverRule.sweep, savings_account=invest)
    with pytest.raises(HTTPException) as early:
        sweep_leftover(db, cfg, checking.id, JAN, dt.date(2026, 1, 20))
    assert early.value.status_code == 422


def test_a_rollover_month_cannot_be_swept(db: Session, checking, invest) -> None:
    cfg = _plan(db, rule=LeftoverRule.rollover, savings_account=invest)
    with pytest.raises(HTTPException) as nope:
        sweep_leftover(db, cfg, checking.id, JAN, dt.date(2026, 2, 2))
    assert nope.value.status_code == 409


def test_rule_is_frozen_per_month(db: Session, checking, invest, cats) -> None:
    """Jan closed under rollover; switching to sweep in Feb doesn't rewrite
    January's carry."""
    cfg = _plan(db, rule=LeftoverRule.rollover, savings_account=invest)
    _spend(db, checking, "1500.00", dt.date(2026, 1, 15), cats["fun"])
    month_figures(db, cfg, dt.date(2026, 1, 20))  # January is materialised
    feb_day = dt.date(2026, 2, 3)
    month_figures(db, cfg, feb_day)  # January frozen
    cfg.leftover_rule = LeftoverRule.sweep
    months = _by_month(db, cfg, feb_day)
    assert months[JAN].leftover_rule == "rollover"
    assert months[dt.date(2026, 2, 1)].leftover_rule == "sweep"
    assert months[dt.date(2026, 2, 1)].spendable_usd == Decimal("2500.00")


def test_editing_the_plan_never_rewrites_past_months(
    db: Session, checking, cats
) -> None:
    cfg = _plan(db)
    month_figures(db, cfg, dt.date(2026, 1, 20))
    feb_day = dt.date(2026, 2, 2)
    month_figures(db, cfg, feb_day)
    cfg.monthly_income_usd = Decimal("5000.00")
    months = _by_month(db, cfg, feb_day)
    assert months[JAN].base_spendable_usd == Decimal("2000.00")
    feb = months[dt.date(2026, 2, 1)]
    assert feb.base_spendable_usd == Decimal("3000.00")
    # January's untouched 2000 rolled over.
    assert feb.spendable_usd == Decimal("5000.00")


def test_months_never_opened_take_the_plan_as_it_is(db: Session, checking) -> None:
    cfg = _plan(db)
    months = _by_month(db, cfg, dt.date(2026, 4, 2))
    assert sorted(months) == [dt.date(2026, m, 1) for m in (1, 2, 3, 4)]
    # Nothing spent for three months, rolled over each time.
    assert months[dt.date(2026, 4, 1)].spendable_usd == Decimal("8000.00")


# ------------------------------------------------------------------ savings

def test_record_savings_is_a_transfer_and_happens_once(
    db: Session, checking, invest
) -> None:
    cfg = _plan(db, savings_account=invest)
    today = dt.date(2026, 1, 5)
    transfer = record_savings(db, cfg, checking.id, today=today)
    assert (transfer.from_account_id, transfer.to_account_id) == (checking.id, invest.id)
    assert transfer.amount_out == transfer.amount_in == Decimal("400.00")
    figures = _by_month(db, cfg, today)[JAN]
    assert figures.savings_recorded
    # Moving savings is not spending.
    assert figures.spent_usd == Decimal("0.00")
    balances = {r.account.id: r.native for r in account_balances(db, today)}
    assert balances[checking.id] == Decimal("4600.00")
    assert balances[invest.id] == Decimal("400.00")

    with pytest.raises(HTTPException) as twice:
        record_savings(db, cfg, checking.id, today=today)
    assert twice.value.status_code == 409


def test_deleting_the_savings_transfer_lets_it_be_recorded_again(
    db: Session, checking, invest
) -> None:
    from backend.services.transfers import delete_transfer

    cfg = _plan(db, savings_account=invest)
    today = dt.date(2026, 1, 5)
    transfer = record_savings(db, cfg, checking.id, today=today)
    delete_transfer(db, db.get(Transfer, transfer.id))
    assert not _by_month(db, cfg, today)[JAN].savings_recorded
    record_savings(db, cfg, checking.id, today=today)


def test_savings_need_a_destination(db: Session, checking) -> None:
    cfg = _plan(db, savings_account=None)
    with pytest.raises(HTTPException) as missing:
        record_savings(db, cfg, checking.id, today=dt.date(2026, 1, 5))
    assert missing.value.status_code == 422


def test_total_saved_is_the_savings_accounts_balance_over_time(
    db: Session, checking, invest
) -> None:
    cfg = _plan(db, savings_account=invest)
    record_savings(db, cfg, checking.id, today=dt.date(2026, 1, 5))
    record_savings(db, cfg, checking.id, today=dt.date(2026, 2, 5))
    total, history = savings_history(db, cfg, dt.date(2026, 2, 20))
    assert total == Decimal("800.00")
    by_month = {p.month: p.balance_usd for p in history}
    assert by_month[dt.date(2025, 12, 1)] == Decimal("0.00")
    assert by_month[JAN] == Decimal("400.00")
    assert by_month[dt.date(2026, 2, 1)] == Decimal("800.00")


# ----------------------------------------------------------- base currency

def _rate(db, day, base, quote, value):
    db.add(FxRate(date=day, base=base, quote=quote, rate=Decimal(value), source="t"))
    db.flush()


def test_brl_user_spending_in_usd_is_converted_into_brl(
    db: Session, cats, api_client, auth_headers
) -> None:
    """A user on BRL records a USD purchase: it counts in BRL at that day's
    rate, against a G stated in BRL."""
    today = dt.date.today()
    _plan(
        db,
        base="BRL",
        income="10000.00",
        fixed=(("Aluguel", "3000.00"),),
        savings="1000.00",
        start=today.replace(day=1),
    )
    db.commit()
    _rate(db, today, "USD", "BRL", "5.00000000")
    _rate(db, today, "BRL", "USD", "0.20000000")
    card = _account(db, "Amex", kind=AccountKind.credit_card, opening="0.00")
    _account(db, "Nubank", currency=Currency.BRL, opening="2000.00")
    resp = api_client.post(
        "/api/transactions",
        json={
            "account_id": card.id,
            "amount": "100.00",
            "date": today.isoformat(),
            "category_id": cats["fun"].id,
        },
        headers=auth_headers,
    )
    assert resp.status_code == 201, resp.text
    txn = resp.json()
    assert txn["currency"] == "USD"
    assert txn["amount_usd"] == "500.00"  # base-currency amount (BRL)
    assert txn["fx_rate_to_usd"] == "5.00000000"
    assert txn["needs_review"] is False

    o = api_client.get("/api/dashboard/overview", headers=auth_headers).json()
    assert o["mode"] == "monthly"
    assert o["base_currency"] == "BRL"
    assert o["monthly_ceiling_usd"] == "6000.00"
    assert o["mtd_spend_usd"] == "500.00"
    assert o["remaining_month_usd"] == "5500.00"
    # Net worth in BRL: 2000 BRL − 100 USD owed on the card (500 BRL).
    assert o["net_worth_usd"] == "1500.00"

    balances = api_client.get("/api/dashboard/balances", headers=auth_headers).json()
    by_name = {a["name"]: a for a in balances["accounts"]}
    assert by_name["Nubank"]["balance_usd"] == "2000.00"
    assert by_name["Amex"]["balance_usd"] == "-500.00"


def test_same_ledger_in_usd_and_in_brl(db: Session, checking, cats) -> None:
    """The same USD purchase is 50 for a USD user and 250 for a BRL one."""
    day = dt.date(2026, 1, 5)
    _rate(db, day, "USD", "BRL", "5.00000000")
    _rate(db, day, "BRL", "USD", "0.20000000")
    from backend.services.fx import convert_to_base

    _plan(db, base="USD")
    assert convert_to_base(db, Decimal("50.00"), "USD", day).amount_base == Decimal("50.00")
    assert convert_to_base(db, Decimal("50.00"), "BRL", day).amount_base == Decimal("10.00")
    cfg = db.query(PlanConfig).one()
    cfg.base_currency = "BRL"
    db.flush()
    forget_base_currency(db)
    assert convert_to_base(db, Decimal("50.00"), "USD", day).amount_base == Decimal("250.00")
    assert convert_to_base(db, Decimal("50.00"), "BRL", day).amount_base == Decimal("50.00")


def test_savings_across_currencies_move_the_right_amounts(
    db: Session, cats
) -> None:
    day = dt.date(2026, 1, 5)
    _rate(db, day, "USD", "BRL", "5.00000000")
    _rate(db, day, "BRL", "USD", "0.20000000")
    usd = _account(db, "Wise USD", currency=Currency.USD, opening="1000.00")
    tesouro = _account(
        db, "Tesouro", kind=AccountKind.investment, currency=Currency.BRL, opening="0.00"
    )
    cfg = _plan(
        db, base="BRL", income="10000.00", fixed=(), savings="400.00", savings_account=tesouro
    )
    transfer = record_savings(db, cfg, usd.id, today=day)
    assert (transfer.currency_out, transfer.amount_out) == ("USD", Decimal("80.00"))
    assert (transfer.currency_in, transfer.amount_in) == ("BRL", Decimal("400.00"))
    total, _ = savings_history(db, cfg, day)
    assert total == Decimal("400.00")


def test_shared_fixed_rent_is_left_out_whole(db: Session, checking, cats) -> None:
    """A rent split with a roommate is a fixed cost: neither the charge nor
    the roommate's slice touches the month's money."""
    cfg = _plan(db)
    roommate = Person(name="Marina", role=PersonRole.roommate)
    db.add(roommate)
    db.flush()
    rent = _spend(db, checking, "3000.00", dt.date(2026, 1, 1), cats["rent"], is_shared=True)
    db.add(ExpenseShare(transaction_id=rent.id, person_id=roommate.id, share_amount_usd=Decimal("1500.00")))
    _spend(db, checking, "100.00", dt.date(2026, 1, 3), cats["groceries"])
    db.flush()
    assert _by_month(db, cfg, dt.date(2026, 1, 10))[JAN].spent_usd == Decimal("100.00")


def test_pace_chart_follows_the_monthly_rules(
    db: Session, checking, cats, api_client, auth_headers
) -> None:
    today = dt.date.today()
    _plan(db, start=today.replace(day=1))
    _spend(db, checking, "1500.00", today, cats["rent"])
    _spend(db, checking, "60.00", today, cats["setup"])
    db.commit()
    pace = api_client.get("/api/dashboard/month-pace", headers=auth_headers).json()
    assert pace["monthly_ceiling_usd"] == "2000.00"
    day = next(d for d in pace["days"] if d["date"] == today.isoformat())
    assert day["spent_usd"] == "60.00"


def test_starting_mid_month_counts_the_month_in_full_and_says_so(
    db: Session, checking, cats
) -> None:
    cfg = _plan(db, start=dt.date(2026, 1, 16))
    months = _by_month(db, cfg, dt.date(2026, 2, 3))
    jan, feb = months[JAN], months[dt.date(2026, 2, 1)]
    assert jan.spendable_usd == Decimal("2000.00")  # not prorated
    assert jan.started_mid_month_on == dt.date(2026, 1, 16)
    assert feb.started_mid_month_on is None
    assert feb.spendable_usd == Decimal("4000.00")  # January rolled over


def test_starting_on_the_first_has_no_note(db: Session, checking) -> None:
    cfg = _plan(db, start=JAN)
    assert _by_month(db, cfg, dt.date(2026, 1, 3))[JAN].started_mid_month_on is None
