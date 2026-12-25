import datetime as dt
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from backend.importers import detect_parser, parse_csv
from backend.models.account import Account
from backend.models.category import Category
from backend.models.enums import (
    AccountKind,
    CategoryNature,
    Currency,
    MerchantMatchType,
)
from backend.models.fx_rate import FxRate
from backend.models.merchant_rule import MerchantRule
from backend.models.transaction import Transaction

CHASE_CSV = (
    b"Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n"
    b"09/01/2026,09/02/2026,TRADER JOE'S #201,Groceries,Sale,-42.17,\n"
    b"09/02/2026,09/03/2026,BLUE BOTTLE,Food,Sale,-6.50,\n"
    b"09/03/2026,09/04/2026,PAYROLL DEPOSIT,,Credit,1500.00,\n"
)

AMEX_CSV = (
    b"Date,Description,Card Member,Account #,Amount\n"
    b"09/01/2026,UNIQLO USA,JANE DOE,-12345,84.20\n"
    b"09/05/2026,AUTOPAY PAYMENT,JANE DOE,-12345,-84.20\n"
)

WISE_CSV = (
    b"TransferWise ID,Date,Amount,Currency,Description,Merchant\n"
    b"TW-1,2026-09-01,-35.00,USD,Card transaction,H MART\n"
    b"TW-2,2026-09-02,-120.00,BRL,Card transaction,PADARIA BRASIL\n"
)

# Wise "Transactions" activity export (the format the balance statement isn't).
WISE_ACTIVITY_CSV = (
    b"ID,Status,Direction,Created on,Finished on,Source fee amount,"
    b"Source fee currency,Target fee amount,Target fee currency,Source name,"
    b'"Source amount (after fees)",Source currency,Target name,'
    b'"Target amount (after fees)",Target currency,Exchange rate,Reference,'
    b"Batch,Created by,Category,Note\n"
    # USD out: paid a friend, $1 fee -> 101.00 leaves the USD balance
    b"TX-1,COMPLETED,OUT,2026-09-01,2026-09-01,1.00,USD,0,,Me,100.00,USD,"
    b"Jane Roe,100.00,USD,1,ref1,,me,,rent share\n"
    # BRL -> USD conversion: $181.50 lands in the USD balance
    b"TX-2,COMPLETED,NEUTRAL,2026-09-03,2026-09-03,0,,0,,Me,1000.00,BRL,"
    b"Me,181.50,USD,0.1815,ref2,,me,,convert\n"
    # USD in: someone paid me
    b"TX-3,COMPLETED,IN,2026-09-04,2026-09-04,0,,0,,Acme Inc,50.00,USD,"
    b"Me,50.00,USD,1,ref3,,me,,invoice\n"
    # cancelled -> skipped
    b"TX-4,CANCELLED,OUT,2026-09-05,,0,,0,,Me,999.00,USD,X,999.00,USD,1,,,,,\n"
    # pure BRL row -> doesn't touch a USD account
    b"TX-5,COMPLETED,OUT,2026-09-06,2026-09-06,0,,0,,Me,80.00,BRL,Padaria,"
    b"80.00,BRL,1,,,,,\n"
)


@pytest.fixture
def chase(db: Session) -> Account:
    a = Account(
        name="Chase",
        institution="Chase",
        kind=AccountKind.checking,
        currency=Currency.USD,
        opening_balance=Decimal("0.00"),
        opening_date=dt.date(2026, 1, 1),
    )
    db.add(a)
    db.flush()
    return a


@pytest.fixture
def wise_brl(db: Session) -> Account:
    a = Account(
        name="Wise BRL",
        institution="Wise",
        kind=AccountKind.checking,
        currency=Currency.BRL,
        opening_balance=Decimal("0.00"),
        opening_date=dt.date(2026, 1, 1),
    )
    db.add(a)
    db.flush()
    return a


# --------------------------------------------------------------- parsers

def test_detect_parser_picks_the_right_one() -> None:
    assert detect_parser(["Transaction Date", "Post Date", "Description", "Amount"]) == "chase"
    assert detect_parser(["Date", "Description", "Card Member", "Amount"]) == "amex"
    assert detect_parser(["TransferWise ID", "Date", "Amount", "Currency"]) == "wise"
    assert detect_parser(["when", "how much", "note"]) == "generic"


def test_chase_signs_and_directions() -> None:
    parser, rows = parse_csv(CHASE_CSV, "USD")
    assert parser == "chase"
    assert [r.direction.value for r in rows] == ["out", "out", "in"]
    assert rows[0].amount == Decimal("42.17")
    assert rows[2].amount == Decimal("1500.00")


def test_amex_charge_is_positive_payment_is_negative() -> None:
    _, rows = parse_csv(AMEX_CSV, "USD")
    assert rows[0].direction.value == "out"  # a charge
    assert rows[1].direction.value == "in"  # a payment
    assert rows[0].merchant_raw == "UNIQLO USA"


def test_wise_reads_currency_per_row() -> None:
    _, rows = parse_csv(WISE_CSV, "BRL")
    assert rows[0].currency == "USD"
    assert rows[1].currency == "BRL"
    assert rows[0].external_id == "TW-1"


def test_wise_activity_export_is_detected() -> None:
    parser, _ = parse_csv(WISE_ACTIVITY_CSV, "USD")
    assert parser == "wise"


def test_wise_activity_export_takes_the_account_currency_side() -> None:
    _, rows = parse_csv(WISE_ACTIVITY_CSV, "USD")
    by_id = {r.external_id: r for r in rows}

    assert set(by_id) == {"TX-1", "TX-2", "TX-3"}  # cancelled + BRL-only dropped

    assert by_id["TX-1"].direction.value == "out"
    assert by_id["TX-1"].amount == Decimal("101.00")  # 100 + 1 fee
    assert by_id["TX-1"].currency == "USD"
    assert by_id["TX-1"].merchant_raw == "Jane Roe"

    assert by_id["TX-2"].direction.value == "in"
    assert by_id["TX-2"].amount == Decimal("181.50")  # target side

    assert by_id["TX-3"].direction.value == "in"
    assert by_id["TX-3"].amount == Decimal("50.00")


def test_wise_activity_export_for_a_brl_account() -> None:
    _, rows = parse_csv(WISE_ACTIVITY_CSV, "BRL")
    by_id = {r.external_id: r for r in rows}
    # TX-2 source side (1000 BRL out) and TX-5 (80 BRL out)
    assert by_id["TX-2"].direction.value == "out"
    assert by_id["TX-2"].amount == Decimal("1000.00")
    assert by_id["TX-2"].currency == "BRL"
    assert by_id["TX-5"].amount == Decimal("80.00")


# --------------------------------------------------------------- preview

def _upload(client, url, account, csv, **extra):
    return client.post(
        url,
        data={"account_id": account.id, **extra},
        files={"file": ("statement.csv", csv, "text/csv")},
    )


def test_preview_classifies_rows_and_applies_rules(
    api_client: TestClient, auth_headers: dict, chase: Account, db: Session
) -> None:
    groceries = Category(name="Groceries", nature=CategoryNature.essential)
    db.add(groceries)
    db.flush()
    db.add(
        MerchantRule(
            pattern="TRADER JOE",
            match_type=MerchantMatchType.contains,
            category_id=groceries.id,
            merchant_clean="Trader Joe's",
        )
    )
    db.flush()

    api_client.headers.update(auth_headers)
    body = _upload(api_client, "/api/imports/preview", chase, CHASE_CSV).json()
    assert body["parser"] == "chase"
    assert body["summary"] == {
        "total": 3,
        "new": 1,
        "duplicate": 0,
        "uncategorized": 2,
        "card_payment": 0,
        "own_transfer": 0,
    }
    tj = body["rows"][0]
    assert tj["category_name"] == "Groceries"
    assert tj["merchant_clean"] == "Trader Joe's"
    assert tj["status"] == "new"


def test_preview_does_not_write(
    api_client: TestClient, auth_headers: dict, chase: Account, db: Session
) -> None:
    api_client.headers.update(auth_headers)
    _upload(api_client, "/api/imports/preview", chase, CHASE_CSV)
    assert db.query(Transaction).count() == 0


# ---------------------------------------------------------------- commit

def test_commit_imports_then_reimport_inserts_nothing(
    api_client: TestClient, auth_headers: dict, chase: Account
) -> None:
    api_client.headers.update(auth_headers)
    first = _upload(api_client, "/api/imports/commit", chase, CHASE_CSV).json()
    assert first["imported_count"] == 3
    assert first["duplicate_count"] == 0

    again = _upload(api_client, "/api/imports/commit", chase, CHASE_CSV).json()
    assert again["imported_count"] == 0
    assert again["duplicate_count"] == 3


def test_commit_honours_overrides_and_skip(
    api_client: TestClient, auth_headers: dict, chase: Account, db: Session
) -> None:
    coffee = Category(name="Coffee", nature=CategoryNature.discretionary)
    db.add(coffee)
    db.flush()
    api_client.headers.update(auth_headers)

    preview = _upload(
        api_client, "/api/imports/preview", chase, CHASE_CSV
    ).json()
    keys = {r["merchant_raw"]: r["key"] for r in preview["rows"]}

    import json

    committed = _upload(
        api_client,
        "/api/imports/commit",
        chase,
        CHASE_CSV,
        overrides=json.dumps({keys["BLUE BOTTLE"]: coffee.id}),
        skip=json.dumps([keys["PAYROLL DEPOSIT"]]),
    ).json()
    assert committed["imported_count"] == 2

    rows = db.query(Transaction).all()
    blue = next(t for t in rows if t.merchant_raw == "BLUE BOTTLE")
    assert blue.category_id == coffee.id
    assert blue.needs_review is False


def test_commit_blocked_in_demo(
    api_client: TestClient, auth_headers: dict, chase: Account, demo_mode
) -> None:
    api_client.headers.update(auth_headers)
    resp = _upload(api_client, "/api/imports/commit", chase, CHASE_CSV)
    assert resp.status_code == 403


def test_wise_import_converts_per_row_currency(
    api_client: TestClient,
    auth_headers: dict,
    wise_brl: Account,
    db: Session,
) -> None:
    db.add(
        FxRate(
            date=dt.date(2026, 9, 2),
            base="BRL",
            quote="USD",
            rate=Decimal("0.19000000"),
            source="test",
        )
    )
    db.flush()
    api_client.headers.update(auth_headers)
    _upload(api_client, "/api/imports/commit", wise_brl, WISE_CSV)

    brl_txn = db.query(Transaction).filter_by(currency="BRL").one()
    assert brl_txn.amount_usd == Decimal("22.80")  # 120 * 0.19


# ---------------------------------------------------------- review queue

def test_review_queue_lists_needs_review(
    api_client: TestClient, auth_headers: dict, chase: Account
) -> None:
    api_client.headers.update(auth_headers)
    _upload(api_client, "/api/imports/commit", chase, CHASE_CSV)
    body = api_client.get("/api/imports/review-queue").json()
    # every row was uncategorized -> all flagged
    assert body["total"] == 3
    assert all(item["source"] == "csv" for item in body["items"])


# ------------------------------------------------------- learning from history

from backend.models.enums import TransactionDirection, TransactionKind  # noqa: E402
from backend.services.merchant_memory import merchant_key  # noqa: E402

# Two metro rides of the same fare on the same day: a Chase export has no ids
# and only the day, so the lines are identical but both are real.
SAME_DAY_CSV = (
    b"Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n"
    b"10/01/2026,10/02/2026,MTA*NYCT PAYGO,Travel,Sale,-2.90,\n"
    b"10/01/2026,10/02/2026,MTA*NYCT PAYGO,Travel,Sale,-2.90,\n"
    b"10/02/2026,10/03/2026,BLUE BOTTLE,Food,Sale,-6.50,\n"
)


def test_identical_lines_in_one_file_are_all_imported(
    api_client: TestClient, auth_headers: dict, chase: Account, db: Session
) -> None:
    api_client.headers.update(auth_headers)
    body = _upload(api_client, "/api/imports/preview", chase, SAME_DAY_CSV).json()
    assert body["summary"]["duplicate"] == 0
    keys = [r["key"] for r in body["rows"]]
    assert len(set(keys)) == 3  # each ride can be skipped on its own

    first = _upload(api_client, "/api/imports/commit", chase, SAME_DAY_CSV).json()
    assert first["imported_count"] == 3
    rides = db.query(Transaction).filter(Transaction.merchant_raw == "MTA*NYCT PAYGO")
    assert rides.count() == 2

    # The same file again: both rides are already there.
    again = _upload(api_client, "/api/imports/commit", chase, SAME_DAY_CSV).json()
    assert again["imported_count"] == 0
    assert again["duplicate_count"] == 3


def test_a_third_identical_ride_in_a_later_file_is_new(
    api_client: TestClient, auth_headers: dict, chase: Account
) -> None:
    api_client.headers.update(auth_headers)
    _upload(api_client, "/api/imports/commit", chase, SAME_DAY_CSV)
    three = SAME_DAY_CSV + b"10/01/2026,10/02/2026,MTA*NYCT PAYGO,Travel,Sale,-2.90,\n"
    res = _upload(api_client, "/api/imports/commit", chase, three).json()
    assert res["imported_count"] == 1
    assert res["duplicate_count"] == 3


def test_skipping_one_of_two_identical_lines_keeps_the_other(
    api_client: TestClient, auth_headers: dict, chase: Account
) -> None:
    api_client.headers.update(auth_headers)
    body = _upload(api_client, "/api/imports/preview", chase, SAME_DAY_CSV).json()
    rides = [r["key"] for r in body["rows"] if r["merchant_raw"] == "MTA*NYCT PAYGO"]
    res = _upload(
        api_client, "/api/imports/commit", chase, SAME_DAY_CSV,
        skip=f'["{rides[1]}"]',
    ).json()
    assert res["imported_count"] == 2


REPEAT_CSV = (
    b"Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n"
    b"10/01/2026,10/02/2026,UBER *TRIP 8F2K,Travel,Sale,-12.00,\n"
    b"10/03/2026,10/04/2026,UBER *TRIP 99XQ,Travel,Sale,-9.00,\n"
    b"10/05/2026,10/06/2026,PADARIA DO ZE,Food,Sale,-5.00,\n"
    b"10/06/2026,10/07/2026,PADARIA DO ZE,Food,Sale,-7.00,\n"
)


def _past(db: Session, account: Account, raw: str, category_id: int | None,
          *, needs_review: bool = False, day: int = 1) -> Transaction:
    txn = Transaction(
        date=dt.date(2026, 9, day),
        account_id=account.id,
        direction=TransactionDirection.out,
        kind=TransactionKind.expense,
        amount=Decimal("10.00"),
        currency="USD",
        fx_rate_to_usd=Decimal("1"),
        amount_usd=Decimal("10.00"),
        category_id=category_id,
        merchant_raw=raw,
        needs_review=needs_review,
    )
    db.add(txn)
    db.flush()
    return txn


def test_merchant_key_drops_ids_and_accents() -> None:
    assert merchant_key("UBER *TRIP 8F2K") == "uber trip"
    assert merchant_key("Uber  Trip-99XQ") == "uber trip"
    assert merchant_key("PÃO DE AÇÚCAR 12/03") == "pao de acucar"
    assert merchant_key("12345") == ""


def test_preview_learns_category_from_history(
    api_client: TestClient, auth_headers: dict, chase: Account, db: Session
) -> None:
    rides = Category(name="Transporte", nature=CategoryNature.essential)
    db.add(rides)
    db.flush()
    _past(db, chase, "UBER *TRIP 1A2B", rides.id)

    api_client.headers.update(auth_headers)
    body = _upload(api_client, "/api/imports/preview", chase, REPEAT_CSV).json()
    uber = [r for r in body["rows"] if r["merchant_raw"].startswith("UBER")]
    assert all(r["category_id"] == rides.id for r in uber)
    assert all(r["category_source"] == "learned" for r in uber)
    assert all(r["status"] == "new" for r in uber)
    assert body["summary"]["uncategorized"] == 2  # the padaria rows


def test_history_that_disagrees_is_not_learned(
    api_client: TestClient, auth_headers: dict, chase: Account, db: Session
) -> None:
    a = Category(name="A", nature=CategoryNature.essential)
    b = Category(name="B", nature=CategoryNature.discretionary)
    db.add_all([a, b])
    db.flush()
    _past(db, chase, "UBER *TRIP 1", a.id, day=1)
    _past(db, chase, "UBER *TRIP 2", b.id, day=2)
    # unconfirmed rows don't teach anything
    _past(db, chase, "PADARIA DO ZE", a.id, needs_review=True, day=3)

    api_client.headers.update(auth_headers)
    body = _upload(api_client, "/api/imports/preview", chase, REPEAT_CSV).json()
    assert body["summary"]["uncategorized"] == 4


def test_rule_wins_over_history(
    api_client: TestClient, auth_headers: dict, chase: Account, db: Session
) -> None:
    a = Category(name="A", nature=CategoryNature.essential)
    b = Category(name="B", nature=CategoryNature.discretionary)
    db.add_all([a, b])
    db.flush()
    _past(db, chase, "UBER *TRIP 1", a.id)
    db.add(MerchantRule(pattern="UBER", match_type=MerchantMatchType.contains,
                        category_id=b.id))
    db.flush()

    api_client.headers.update(auth_headers)
    body = _upload(api_client, "/api/imports/preview", chase, REPEAT_CSV).json()
    uber = [r for r in body["rows"] if r["merchant_raw"].startswith("UBER")]
    assert {r["category_id"] for r in uber} == {b.id}
    assert {r["category_source"] for r in uber} == {"rule"}


def test_commit_spreads_one_choice_to_the_same_merchant(
    api_client: TestClient, auth_headers: dict, chase: Account, db: Session
) -> None:
    import json

    bakery = Category(name="Padaria", nature=CategoryNature.discretionary)
    db.add(bakery)
    db.flush()
    api_client.headers.update(auth_headers)
    preview = _upload(api_client, "/api/imports/preview", chase, REPEAT_CSV).json()
    first = next(r for r in preview["rows"] if r["merchant_raw"] == "PADARIA DO ZE")

    _upload(api_client, "/api/imports/commit", chase, REPEAT_CSV,
            overrides=json.dumps({first["key"]: bakery.id}))
    padaria = db.query(Transaction).filter_by(merchant_raw="PADARIA DO ZE").all()
    assert len(padaria) == 2
    assert all(t.category_id == bakery.id and not t.needs_review for t in padaria)


def test_categorizing_in_review_clears_it_and_its_twins(
    api_client: TestClient, auth_headers: dict, chase: Account, db: Session
) -> None:
    rides = Category(name="Transporte", nature=CategoryNature.essential)
    other = Category(name="Outro", nature=CategoryNature.essential)
    db.add_all([rides, other])
    db.flush()
    one = _past(db, chase, "UBER *TRIP 1", None, needs_review=True, day=1)
    two = _past(db, chase, "UBER *TRIP 2", None, needs_review=True, day=2)
    # already categorised: left alone
    three = _past(db, chase, "UBER *TRIP 3", other.id, needs_review=True, day=3)
    stranger = _past(db, chase, "LYFT RIDE", None, needs_review=True, day=4)

    api_client.headers.update(auth_headers)
    resp = api_client.patch(f"/api/transactions/{one.id}",
                            json={"category_id": rides.id})
    assert resp.status_code == 200
    assert resp.json()["needs_review"] is False
    db.expire_all()
    assert (two.category_id, two.needs_review) == (rides.id, False)
    assert (three.category_id, three.needs_review) == (other.id, True)
    assert (stranger.category_id, stranger.needs_review) == (None, True)


def test_bulk_categorize_clears_review(
    api_client: TestClient, auth_headers: dict, chase: Account, db: Session
) -> None:
    rides = Category(name="Transporte", nature=CategoryNature.essential)
    db.add(rides)
    db.flush()
    one = _past(db, chase, "UBER *TRIP 1", None, needs_review=True)
    api_client.headers.update(auth_headers)
    resp = api_client.post("/api/transactions/bulk-categorize",
                           json={"transaction_ids": [one.id], "category_id": rides.id})
    assert resp.json() == {"updated": 1}
    db.expire_all()
    assert (one.category_id, one.needs_review) == (rides.id, False)


# ------------------------------------------------------------- bank labels

BANK_CSV = (
    b"Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n"
    b"11/01/2026,11/02/2026,NEW CORNER MARKET,Groceries,Sale,-20.00,\n"
    b"11/02/2026,11/03/2026,TRATTORIA ROMA,Food & Drink,Sale,-30.00,\n"
    b"11/03/2026,11/04/2026,BLUE BOTTLE,Food & Drink,Sale,-6.00,\n"
    b"11/04/2026,11/05/2026,BLUE BOTTLE,Food & Drink,Sale,-6.00,\n"
    b"11/05/2026,11/06/2026,MYSTERY SHOP,Professional Services,Sale,-9.00,\n"
)


BANK_CSV2 = BANK_CSV + (
    b"11/06/2026,11/07/2026,CAFE NOVO,Food & Drink,Sale,-4.00,\n"
)


def test_bank_label_matches_a_category_by_name(
    api_client: TestClient, auth_headers: dict, chase: Account, db: Session
) -> None:
    mercado = Category(name="Mercado", nature=CategoryNature.essential)
    db.add(mercado)
    db.flush()
    api_client.headers.update(auth_headers)
    body = _upload(api_client, "/api/imports/preview", chase, BANK_CSV).json()
    rows = {r["merchant_raw"]: r for r in body["rows"]}
    market = rows["NEW CORNER MARKET"]
    assert (market["category_id"], market["category_source"]) == (mercado.id, "bank")
    assert market["bank_category"] == "Groceries"
    assert market["status"] == "new"
    assert rows["MYSTERY SHOP"]["category_id"] is None


def test_bank_label_follows_the_users_habit_in_the_file(
    api_client: TestClient, auth_headers: dict, chase: Account, db: Session
) -> None:
    coffee = Category(name="Coffee", nature=CategoryNature.discretionary)
    eating = Category(name="Eating out", nature=CategoryNature.discretionary)
    db.add_all([coffee, eating])
    db.flush()
    # one "Food & Drink" place filed as Coffee, however often, is no habit
    _past(db, chase, "BLUE BOTTLE", coffee.id)
    api_client.headers.update(auth_headers)
    body = _upload(api_client, "/api/imports/preview", chase, BANK_CSV).json()
    rows = {r["merchant_raw"]: r for r in body["rows"]}
    assert rows["TRATTORIA ROMA"]["category_id"] == eating.id

    # two different places filed as Coffee are: it wins over the synonym
    _past(db, chase, "TRATTORIA ROMA", coffee.id, day=2)
    body = _upload(api_client, "/api/imports/preview", chase, BANK_CSV2).json()
    rows = {r["merchant_raw"]: r for r in body["rows"]}
    assert rows["CAFE NOVO"]["category_id"] == coffee.id
    assert rows["CAFE NOVO"]["category_source"] == "bank"


def test_bank_label_never_picks_an_income_category(
    api_client: TestClient, auth_headers: dict, chase: Account, db: Session
) -> None:
    db.add(Category(name="Groceries", nature=CategoryNature.income))
    db.flush()
    api_client.headers.update(auth_headers)
    body = _upload(api_client, "/api/imports/preview", chase, BANK_CSV).json()
    rows = {r["merchant_raw"]: r for r in body["rows"]}
    assert rows["NEW CORNER MARKET"]["category_id"] is None


def test_commit_keeps_bank_guesses(
    api_client: TestClient, auth_headers: dict, chase: Account, db: Session
) -> None:
    mercado = Category(name="Mercado", nature=CategoryNature.essential)
    db.add(mercado)
    db.flush()
    api_client.headers.update(auth_headers)
    _upload(api_client, "/api/imports/commit", chase, BANK_CSV)
    market = db.query(Transaction).filter_by(merchant_raw="NEW CORNER MARKET").one()
    assert (market.category_id, market.needs_review) == (mercado.id, False)


# ----------------------------------------------------------- card payments

from backend.models.transfer import Transfer  # noqa: E402
from backend.services.card_payments import is_card_payment  # noqa: E402

CHECKING_CSV = (
    b"Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\n"
    b"DEBIT,12/03/2026,AMEX EPAYMENT ACH PMT W1234,-500.00,ACH_DEBIT,,\n"
    b"DEBIT,12/04/2026,ZELLE PAYMENT TO JOHN 123,-40.00,QUICKPAY,,\n"
    b"DEBIT,12/05/2026,WHOLE FOODS MARKET,-30.00,DEBIT_CARD,,\n"
)
CARD_CSV = (
    b"Date,Description,Card Member,Account #,Amount\n"
    b"12/05/2026,AUTOPAY PAYMENT - THANK YOU,JANE DOE,-12345,-500.00\n"
    b"12/06/2026,UNIQLO USA,JANE DOE,-12345,84.20\n"
    b"12/07/2026,UNIQLO USA REFUND,JANE DOE,-12345,-20.00\n"
)


@pytest.fixture
def amex(db: Session) -> Account:
    a = Account(
        name="Amex", institution="American Express", kind=AccountKind.credit_card,
        currency=Currency.USD, opening_balance=Decimal("0.00"),
        opening_date=dt.date(2026, 1, 1),
    )
    db.add(a)
    db.flush()
    return a


@pytest.mark.parametrize(
    ("kind", "direction", "text", "expected"),
    [
        (AccountKind.checking, "out", "AMEX EPAYMENT ACH PMT", True),
        (AccountKind.checking, "out", "Payment to Chase card ending in 1234", True),
        (AccountKind.checking, "out", "CHASE CREDIT CRD AUTOPAY", True),
        (AccountKind.checking, "out", "Pagamento de fatura", True),
        (AccountKind.checking, "out", "NU PAGAMENTOS PAGTO FATURA", True),
        (AccountKind.checking, "out", "ZELLE PAYMENT TO JOHN", False),
        (AccountKind.checking, "out", "PAG*JoseDaSilva", False),
        (AccountKind.checking, "out", "WHOLE FOODS MARKET", False),
        (AccountKind.checking, "in", "AMEX EPAYMENT", False),
        (AccountKind.credit_card, "in", "AUTOPAY PAYMENT - THANK YOU", True),
        (AccountKind.credit_card, "in", "Pagamento recebido", True),
        (AccountKind.credit_card, "in", "PAYMENT REFUND", False),
        (AccountKind.credit_card, "in", "UNIQLO USA", False),
        (AccountKind.credit_card, "out", "AUTOPAY PAYMENT", False),
    ],
)
def test_card_payment_detection(kind, direction, text, expected) -> None:
    account = Account(name="x", institution="", kind=kind)
    assert is_card_payment(
        account, TransactionDirection(direction), text, set()
    ) is expected


def test_card_payment_matches_the_users_own_card_name() -> None:
    checking = Account(name="Chase", institution="Chase", kind=AccountKind.checking)
    assert is_card_payment(
        checking, TransactionDirection.out, "MACYS ONLINE PAYMENT", {"macy s", "macys"}
    )


def test_card_payments_import_as_one_transfer(
    api_client: TestClient, auth_headers: dict, chase: Account, amex: Account,
    db: Session,
) -> None:
    api_client.headers.update(auth_headers)
    preview = _upload(api_client, "/api/imports/preview", chase, CHECKING_CSV).json()
    assert preview["summary"]["card_payment"] == 1
    payment_row = next(r for r in preview["rows"] if r["merchant_raw"].startswith("AMEX"))
    assert payment_row["status"] == "card_payment"
    assert payment_row["category_id"] is None

    _upload(api_client, "/api/imports/commit", chase, CHECKING_CSV)
    out_leg = db.query(Transaction).filter(Transaction.merchant_raw.like("AMEX%")).one()
    assert out_leg.kind == TransactionKind.transfer
    assert out_leg.needs_review is False
    assert out_leg.transfer_group_id is None  # the card side isn't in yet

    _upload(api_client, "/api/imports/commit", amex, CARD_CSV)
    in_leg = db.query(Transaction).filter(Transaction.merchant_raw.like("AUTOPAY%")).one()
    db.refresh(out_leg)
    assert in_leg.kind == TransactionKind.transfer
    assert in_leg.transfer_group_id == out_leg.transfer_group_id is not None
    transfer = db.query(Transfer).one()
    assert (transfer.from_account_id, transfer.to_account_id) == (chase.id, amex.id)
    assert transfer.fx_cost_usd == 0

    refund = db.query(Transaction).filter(Transaction.merchant_raw.like("%REFUND")).one()
    assert refund.kind == TransactionKind.income

    # balances still move: checking -500 -40 -30; the card +500 +20 -84.20
    balances = {a["name"]: a["balance"] for a in api_client.get("/api/accounts").json()}
    assert balances["Chase"] == "-570.00"
    assert balances["Amex"] == "435.80"


def test_choosing_a_category_unmarks_a_payment(
    api_client: TestClient, auth_headers: dict, chase: Account, db: Session
) -> None:
    import json

    other = Category(name="Bills", nature=CategoryNature.fixed)
    db.add(other)
    db.flush()
    api_client.headers.update(auth_headers)
    preview = _upload(api_client, "/api/imports/preview", chase, CHECKING_CSV).json()
    key = next(r["key"] for r in preview["rows"] if r["status"] == "card_payment")
    _upload(api_client, "/api/imports/commit", chase, CHECKING_CSV,
            overrides=json.dumps({key: other.id}))
    leg = db.query(Transaction).filter(Transaction.merchant_raw.like("AMEX%")).one()
    assert (leg.kind, leg.category_id) == (TransactionKind.expense, other.id)


def test_a_lone_payment_leg_can_be_turned_back_into_an_expense(
    api_client: TestClient, auth_headers: dict, chase: Account, db: Session
) -> None:
    api_client.headers.update(auth_headers)
    _upload(api_client, "/api/imports/commit", chase, CHECKING_CSV)
    leg = db.query(Transaction).filter(Transaction.merchant_raw.like("AMEX%")).one()
    # editing other fields keeps it a transfer
    kept = api_client.patch(f"/api/transactions/{leg.id}",
                            json={"kind": "transfer", "direction": "out",
                                  "notes": "checked"})
    assert kept.status_code == 200 and kept.json()["kind"] == "transfer"
    resp = api_client.patch(f"/api/transactions/{leg.id}", json={"kind": "expense"})
    assert resp.status_code == 200
    assert (resp.json()["kind"], resp.json()["direction"]) == ("expense", "out")
