"""Money moved between the user's own accounts (Wise -> Chase) is a transfer,
never spending or income, and its two sides become one transfer."""

import datetime as dt
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from backend.importers.base import ParsedRow
from backend.integrations import wise
from backend.models.account import Account
from backend.models.category import Category
from backend.models.enums import (
    AccountKind,
    CategoryNature,
    Currency,
    TransactionDirection,
    TransactionKind,
    TransactionSource,
)
from backend.models.transaction import Transaction
from backend.models.transfer import Transfer
from backend.models.user import User
from backend.services.imports import commit_preview, preview_rows
from tests.conftest import OWNER_ID

NAME = "Ana Lima Souza"


def _account(db: Session, name: str, institution: str, kind=AccountKind.checking):
    a = Account(
        name=name,
        institution=institution,
        kind=kind,
        currency=Currency.USD,
        opening_balance=Decimal("0.00"),
        opening_date=dt.date(2026, 1, 1),
    )
    db.add(a)
    db.flush()
    return a


@pytest.fixture
def chase(db: Session) -> Account:
    return _account(db, "Chase", "Chase")


@pytest.fixture
def wise_usd(db: Session) -> Account:
    return _account(db, "Wise USD", "Wise")


@pytest.fixture
def named(db: Session) -> None:
    db.get(User, OWNER_ID).name = NAME
    db.flush()


def _row(merchant: str, amount: str, direction: str, day: int = 3, **kw) -> ParsedRow:
    return ParsedRow(
        date=dt.date(2026, 10, day),
        amount=Decimal(amount),
        direction=TransactionDirection(direction),
        currency="USD",
        merchant_raw=merchant,
        **kw,
    )


def _upload(client: TestClient, account: Account, csv: bytes):
    return client.post(
        "/api/imports/commit",
        data={"account_id": account.id},
        files={"file": ("statement.csv", csv, "text/csv")},
    ).json()


HEADER = b"Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\n"


# ------------------------------------------------------------- recognising


def test_chase_line_naming_the_wise_account_is_a_transfer(
    db: Session, chase: Account, wise_usd: Account
) -> None:
    preview = preview_rows(
        db,
        chase,
        "x.csv",
        "chase",
        [
            _row("WISE US INC DES:WISE ID:123", "500.00", "in"),
            _row("WHOLE FOODS", "40.00", "out"),
        ],
    )
    assert [r.status for r in preview.rows] == ["own_transfer", "uncategorized"]
    assert preview.summary["own_transfer"] == 1


def test_no_wise_account_no_transfer(db: Session, chase: Account) -> None:
    preview = preview_rows(
        db, chase, "x.csv", "chase", [_row("WISE US INC", "500.00", "in")]
    )
    assert preview.rows[0].status != "own_transfer"


def test_own_full_name_is_a_transfer_but_a_relative_is_not(
    db: Session, chase: Account, named: None
) -> None:
    preview = preview_rows(
        db,
        chase,
        "x.csv",
        "chase",
        [
            _row("Zelle payment to Ana Souza", "100.00", "out"),
            _row("Zelle payment from Carlos Souza", "300.00", "in"),
        ],
    )
    assert [r.status for r in preview.rows] == ["own_transfer", "uncategorized"]


def test_a_card_statement_is_left_to_card_payments(
    db: Session, wise_usd: Account
) -> None:
    card = _account(db, "Sapphire", "Chase", AccountKind.credit_card)
    preview = preview_rows(
        db, card, "x.csv", "chase", [_row("WISE REFUND", "5.00", "in")]
    )
    assert preview.rows[0].status != "own_transfer"


def test_the_account_own_name_does_not_count(
    db: Session, chase: Account, wise_usd: Account
) -> None:
    # On the Wise statement, "Wise" is the account itself, not another one.
    preview = preview_rows(
        db, wise_usd, "Wise", "wise_api", [_row("Wise cashback", "2.00", "in")]
    )
    assert preview.rows[0].status != "own_transfer"


# ---------------------------------------------------------------- the Wise API


def _activity(id_, type_, title, primary, secondary="", desc=""):
    return {
        "id": id_,
        "type": type_,
        "status": "COMPLETED",
        "title": title,
        "description": desc,
        "primaryAmount": primary,
        "secondaryAmount": secondary,
        "createdOn": "2026-10-03T15:00:00.000Z",
    }


def test_wise_marks_sends_to_herself_and_top_ups() -> None:
    acts = wise.Activities(
        [
            _activity("1", "TRANSFER", f"<strong>{NAME}</strong>", "500 USD", "501.13 USD", "Sent"),
            _activity("2", "TRANSFER", "<strong>Carlos Souza</strong>", "50 USD", "", "Sent"),
            _activity("3", "BALANCE_DEPOSIT", "To USD", "<positive>+ 200 USD</positive>", "", "Added"),
            _activity("4", "TRANSFER", "<strong>Pierre Martin</strong>", "100 EUR", "117.40 USD", "Sent"),
        ]
    )
    acts.owner_name = NAME
    rows = wise.to_rows(acts, "USD", "UTC").rows
    by_id = {r.external_id: r for r in rows}
    assert by_id["wise:1"].own_transfer and by_id["wise:3"].own_transfer
    assert not by_id["wise:2"].own_transfer and not by_id["wise:4"].own_transfer
    # What left the balance: the send plus its fee, the dollars behind euros.
    assert by_id["wise:1"].amount == Decimal("501.13")
    assert by_id["wise:4"].amount == Decimal("117.40")
    assert by_id["wise:4"].currency == "USD"


# ----------------------------------------------------------------- pairing


def test_wise_send_and_chase_deposit_become_one_transfer(
    api_client: TestClient,
    auth_headers: dict,
    db: Session,
    chase: Account,
    wise_usd: Account,
) -> None:
    # Wise: 500 arrive, 501.13 leave (the fee).
    wise_rows = [_row(NAME, "501.13", "out", own_transfer=True, external_id="wise:1")]
    commit_preview(
        db,
        wise_usd,
        preview_rows(db, wise_usd, "Wise", "wise_api", wise_rows),
        source=TransactionSource.api,
    )
    leg = db.query(Transaction).filter_by(account_id=wise_usd.id).one()
    assert leg.kind == TransactionKind.transfer
    assert leg.transfer_group_id is None  # the other side isn't there yet

    api_client.headers.update(auth_headers)
    csv = HEADER + b"CREDIT,10/05/2026,WISE US INC DES:WISE ID:99,500.00,ACH_CREDIT,900.00,,\n"
    res = _upload(api_client, chase, csv)
    assert res["imported_count"] == 1

    db.refresh(leg)
    deposit = db.query(Transaction).filter_by(account_id=chase.id).one()
    assert deposit.kind == TransactionKind.transfer
    assert deposit.transfer_group_id == leg.transfer_group_id is not None
    transfer = db.query(Transfer).one()
    assert transfer.from_account_id == wise_usd.id
    assert transfer.to_account_id == chase.id
    assert transfer.amount_out == Decimal("501.13")
    assert transfer.amount_in == Decimal("500.00")
    assert transfer.fx_cost_usd == Decimal("1.13")


def test_a_far_off_amount_is_not_paired(
    db: Session, chase: Account, wise_usd: Account
) -> None:
    commit_preview(
        db,
        wise_usd,
        preview_rows(
            db, wise_usd, "Wise", "wise_api", [_row(NAME, "500.00", "out", own_transfer=True)]
        ),
    )
    commit_preview(
        db,
        chase,
        preview_rows(db, chase, "x.csv", "chase", [_row("WISE US INC", "300.00", "in")]),
    )
    assert db.query(Transfer).count() == 0
    assert all(
        t.kind == TransactionKind.transfer for t in db.query(Transaction).all()
    )


def test_picking_a_category_imports_it_as_money_in(
    db: Session, chase: Account, wise_usd: Account
) -> None:
    from backend.models.category import Category
    from backend.models.enums import CategoryNature

    gift = Category(name="Family", nature=CategoryNature.income)
    db.add(gift)
    db.flush()
    preview = preview_rows(db, chase, "x.csv", "chase", [_row("WISE US INC", "80.00", "in")])
    commit_preview(db, chase, preview, overrides={preview.rows[0].key: gift.id})
    txn = db.query(Transaction).one()
    assert txn.kind == TransactionKind.income
    assert txn.category_id == gift.id


# ------------------------------------------ rows imported before all this


def _old(
    db: Session,
    account: Account,
    merchant: str,
    amount: str,
    direction: str,
    day: int = 3,
    category: Category | None = None,
) -> Transaction:
    """A row as an import from before own transfers were recognised left it."""
    going_in = direction == "in"
    txn = Transaction(
        date=dt.date(2026, 10, day),
        account_id=account.id,
        direction=TransactionDirection(direction),
        kind=TransactionKind.income if going_in else TransactionKind.expense,
        amount=Decimal(amount),
        currency="USD",
        fx_rate_to_usd=Decimal("1"),
        amount_usd=Decimal(amount),
        merchant_raw=merchant,
        source=TransactionSource.csv,
        category_id=category.id if category else None,
        needs_review=category is None,
    )
    db.add(txn)
    db.flush()
    return txn


def test_old_rows_between_own_accounts_become_transfers(
    api_client: TestClient,
    auth_headers: dict,
    db: Session,
    chase: Account,
    wise_usd: Account,
    named: None,
) -> None:
    api_client.headers.update(auth_headers)
    gift = Category(name="Family", nature=CategoryNature.income)
    db.add(gift)
    db.flush()
    by_account = _old(db, chase, "Ana Lima S WISE 2264 WEB ID: 45", "3998.87", "in")
    by_name = _old(
        db, chase, "REAL TIME TRANSFER RECD FROM: Ana Lima Souza", "98.87", "in", 9
    )
    # Given a category by the user: not a transfer, whatever it reads like.
    relative = _old(db, chase, "Carlos Souza WISE 2271", "1198.87", "in", 10, gift)
    shop = _old(db, chase, "WHOLE FOODS", "40.00", "out")

    assert api_client.get("/api/transfers/own-candidates").json() == {"count": 2}
    res = api_client.post("/api/transfers/adopt-own").json()
    assert res == {"converted": 2, "paired": 0}

    for txn in (by_account, by_name):
        assert txn.kind == TransactionKind.transfer
        assert txn.needs_review is False
    assert relative.kind == TransactionKind.income
    assert shop.kind == TransactionKind.expense
    assert shop.needs_review is True
    # Nothing left to adopt, and the balance didn't move.
    assert api_client.get("/api/transfers/own-candidates").json() == {"count": 0}


def test_old_rows_pair_when_both_sides_are_in_the_ledger(
    api_client: TestClient,
    auth_headers: dict,
    db: Session,
    chase: Account,
    wise_usd: Account,
    named: None,
) -> None:
    api_client.headers.update(auth_headers)
    sent = _old(db, wise_usd, "Ana Lima Souza", "500.00", "out")
    arrived = _old(db, chase, "Ana Lima S WISE 2264 WEB ID: 45", "498.87", "in", 4)

    res = api_client.post("/api/transfers/adopt-own").json()
    assert res == {"converted": 2, "paired": 1}
    assert sent.transfer_group_id is not None
    assert sent.transfer_group_id == arrived.transfer_group_id
    transfer = db.query(Transfer).one()
    assert transfer.from_account_id == wise_usd.id
    assert transfer.to_account_id == chase.id
    assert transfer.amount_out == Decimal("500.00")
    assert transfer.amount_in == Decimal("498.87")
