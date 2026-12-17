"""Brazilian bank statements: Nubank (card and account), Inter, Itaú, OFX and
the Portuguese-aware generic parser."""

import datetime as dt
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from backend.importers import PARSER_NAMES, ParseError, parse_csv
from backend.importers.base import (
    infer_dayfirst,
    parse_amount_locale,
    parse_br_amount,
    parse_date,
)
from backend.models.account import Account
from backend.models.enums import AccountKind, Currency, TransactionKind
from backend.models.transaction import Transaction

# ------------------------------------------------------------------ samples

NUBANK_CARD_CSV = (
    b"date,title,amount\n"
    b"2026-03-02,Mercado Bom,123.45\n"
    b"2026-03-05,Uber *Trip,23.90\n"
    b"2026-03-10,Pagamento recebido,-500.00\n"
    b"2026-03-12,Estorno de \"Loja X\",-40.00\n"
    b"2026-03-15,Netflix.Com - Parcela 2/3,1234.56\n"
)

NUBANK_ACCOUNT_CSV = (
    "Data,Valor,Identificador,Descrição\n"
    "03/04/2026,-45.90,65f0c1a2-0001,Compra no débito - Mercado Bom\n"
    "05/04/2026,1500.00,65f0c1a2-0002,"
    "Transferência recebida pelo Pix - Fulano de Tal - •••.123.456-•• - BCO\n"
    "20/04/2026,-200.00,65f0c1a2-0003,"
    "Transferência enviada pelo Pix - Ciclana - •••.654.321-••\n"
    "25/04/2026,-812.34,65f0c1a2-0004,Pagamento de fatura\n"
).encode()

INTER_ACCOUNT_CSV = (
    "Extrato Conta Corrente \n"
    "Conta ;12345678\n"
    "Período ;01/03/2026 a 31/03/2026\n"
    "Saldo ;5.000,00\n"
    "\n"
    "Data Lançamento;Histórico;Descrição;Valor;Saldo\n"
    "02/03/2026;Pix enviado ;Fulano de Tal;-1.234,56;3.765,44\n"
    "03/03/2026;Compra no debito;PADARIA BRASIL;-12,50;3.752,94\n"
    "13/03/2026;Pix recebido;Empresa XYZ Ltda;10.000,00;13.752,94\n"
    "20/03/2026;Pagamento efetuado;Pagamento de fatura;-2.000,00;11.752,94\n"
).encode("cp1252")  # Inter's exports are Windows-1252

INTER_CARD_CSV = (
    "Data;Lançamento;Categoria;Tipo;Valor\n"
    "05/03/2026;PADARIA BRASIL;RESTAURANTES;Compra à vista;R$ 32,90\n"
    "14/03/2026;LOJA DE MOVEIS;CASA;Parcela 2/10;R$ 1.234,56\n"
    "20/03/2026;PAGAMENTO ON LINE;OUTROS;Pagamento;-R$ 2.000,00\n"
).encode()

ITAU_CSV = (
    "data;lançamento;valor\n"
    "01/03/2026;SALDO ANTERIOR;1.000,00\n"
    "02/03/2026;PIX TRANSF FULANO 02/03;-1.234,56\n"
    "13/03/2026;REND PAGO APLIC AUT MAIS;0,37\n"
    "13/03/2026;SALDO DO DIA;-234,19\n"
).encode()

ITAU_TXT_NO_HEADER = (
    b"02/03/2026;PIX TRANSF FULANO 02/03;-1.234,56\n"
    b"13/03/2026;REND PAGO APLIC AUT MAIS;0,37\n"
    b"14/03/2026;ITAU BLACK 3097-5555;-850,00\n"
)

# OFX 1.x SGML (Itaú's usual export): header lines, no closing leaf tags,
# Windows-1252.
OFX_SGML_BANK = (
    "OFXHEADER:100\r\n"
    "DATA:OFXSGML\r\n"
    "VERSION:102\r\n"
    "SECURITY:NONE\r\n"
    "ENCODING:USASCII\r\n"
    "CHARSET:1252\r\n"
    "COMPRESSION:NONE\r\n"
    "OLDFILEUID:NONE\r\n"
    "NEWFILEUID:NONE\r\n"
    "\r\n"
    "<OFX>\r\n"
    "<SIGNONMSGSRSV1><SONRS><STATUS><CODE>0<SEVERITY>INFO</STATUS>"
    "<DTSERVER>20260331120000[-03:EST]<LANGUAGE>POR</SONRS></SIGNONMSGSRSV1>\r\n"
    "<BANKMSGSRSV1><STMTTRNRS><TRNUID>1001<STATUS><CODE>0<SEVERITY>INFO</STATUS>\r\n"
    "<STMTRS><CURDEF>BRL\r\n"
    "<BANKACCTFROM><BANKID>0341<ACCTID>12345-6<ACCTTYPE>CHECKING</BANKACCTFROM>\r\n"
    "<BANKTRANLIST><DTSTART>20260301<DTEND>20260331\r\n"
    "<STMTTRN>\r\n<TRNTYPE>DEBIT\r\n<DTPOSTED>20260304120000[-03:EST]\r\n"
    "<TRNAMT>-1234.56\r\n<FITID>20260304001\r\n<MEMO>PIX TRANSF JOÃO 04/03\r\n"
    "</STMTTRN>\r\n"
    "<STMTTRN>\r\n<TRNTYPE>CREDIT\r\n<DTPOSTED>20260305\r\n"
    "<TRNAMT>5000.00\r\n<FITID>20260305001\r\n<NAME>SALARIO\r\n"
    "<MEMO>SALARIO EMPRESA XYZ\r\n</STMTTRN>\r\n"
    "<STMTTRN>\r\n<TRNTYPE>DEBIT\r\n<DTPOSTED>20260310\r\n"
    "<TRNAMT>-812,34\r\n<FITID>20260310001\r\n<NAME>ITAU BLACK\r\n"
    "<MEMO>PAGAMENTO FATURA\r\n</STMTTRN>\r\n"
    "</BANKTRANLIST>\r\n"
    "<LEDGERBAL><BALAMT>2953.10<DTASOF>20260331</LEDGERBAL>\r\n"
    "</STMTRS></STMTTRNRS></BANKMSGSRSV1>\r\n</OFX>\r\n"
).encode("cp1252")

OFX_XML_CARD = b"""<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<?OFX OFXHEADER="200" VERSION="220" SECURITY="NONE" OLDFILEUID="NONE" NEWFILEUID="NONE"?>
<OFX>
  <CREDITCARDMSGSRSV1>
    <CCSTMTTRNRS>
      <TRNUID>1</TRNUID>
      <STATUS><CODE>0</CODE><SEVERITY>INFO</SEVERITY></STATUS>
      <CCSTMTRS>
        <CURDEF>BRL</CURDEF>
        <CCACCTFROM><ACCTID>5555********1234</ACCTID></CCACCTFROM>
        <BANKTRANLIST>
          <DTSTART>20260301</DTSTART><DTEND>20260331</DTEND>
          <STMTTRN>
            <TRNTYPE>DEBIT</TRNTYPE>
            <DTPOSTED>20260306000000[-3:BRT]</DTPOSTED>
            <TRNAMT>-89.90</TRNAMT>
            <FITID>cc-0001</FITID>
            <NAME>IFOOD *Restaurante</NAME>
            <MEMO>IFOOD *Restaurante</MEMO>
          </STMTTRN>
          <STMTTRN>
            <TRNTYPE>CREDIT</TRNTYPE>
            <DTPOSTED>20260312</DTPOSTED>
            <TRNAMT>1500.00</TRNAMT>
            <FITID>cc-0002</FITID>
            <NAME>Pagamento recebido</NAME>
          </STMTTRN>
          <STMTTRN>
            <TRNTYPE>DEBIT</TRNTYPE>
            <DTPOSTED>20260315</DTPOSTED>
            <TRNAMT>-45.00</TRNAMT>
            <FITID>cc-0003</FITID>
            <NAME>AMAZON</NAME>
            <MEMO>Livros &amp; Cia - Parcela 1/2</MEMO>
          </STMTTRN>
        </BANKTRANLIST>
      </CCSTMTRS>
    </CCSTMTTRNRS>
  </CREDITCARDMSGSRSV1>
</OFX>
"""

GENERIC_BR_CSV = (
    "Data da Compra;Estabelecimento;Categoria;Valor (R$)\n"
    "03/04/2026;Drogaria São Paulo;Saúde;-R$ 1.234,56\n"
    "10/04/2026;Pix recebido;;R$ 500,00\n"
    "11/04/2026;Posto Shell;Transporte;10,00-\n"
).encode("latin-1")


def _one(rows, merchant_prefix):
    return next(r for r in rows if r.merchant_raw.startswith(merchant_prefix))


# ------------------------------------------------------------------ helpers


def test_brazilian_amounts() -> None:
    assert parse_br_amount("-1.234,56") == Decimal("-1234.56")
    assert parse_br_amount("R$ 1.234,56") == Decimal("1234.56")
    assert parse_br_amount("-R$ 10,00") == Decimal("-10.00")
    assert parse_br_amount("R$ -10,00") == Decimal("-10.00")
    assert parse_br_amount("10,00-") == Decimal("-10.00")
    assert parse_br_amount("0,37") == Decimal("0.37")
    assert parse_amount_locale("1,234.56", ".") == Decimal("1234.56")
    with pytest.raises(ParseError):
        parse_br_amount("abc")


def test_date_order() -> None:
    # The US parsers keep month-first; Brazilian ones say day-first.
    assert parse_date("03/04/2026") == dt.date(2026, 3, 4)
    assert parse_date("03/04/2026", dayfirst=True) == dt.date(2026, 4, 3)
    assert parse_date("2026-04-03", dayfirst=True) == dt.date(2026, 4, 3)
    assert infer_dayfirst(["03/04/2026", "25/04/2026"], False) is True
    assert infer_dayfirst(["03/04/2026", "04/25/2026"], True) is False
    assert infer_dayfirst(["03/04/2026"], True) is True
    assert infer_dayfirst(["03/04/2026"], False) is False


def test_all_brazilian_parsers_are_selectable() -> None:
    for name in ("nubank_card", "nubank_account", "inter", "itau", "ofx"):
        assert name in PARSER_NAMES


# ------------------------------------------------------------------ Nubank


def test_nubank_card() -> None:
    parser, rows = parse_csv(NUBANK_CARD_CSV, "BRL")
    assert parser == "nubank_card"
    assert len(rows) == 5

    mercado = rows[0]
    assert mercado.date == dt.date(2026, 3, 2)
    assert mercado.amount == Decimal("123.45")
    assert mercado.direction.value == "out"  # purchases are positive
    assert mercado.merchant_raw == "Mercado Bom"
    assert mercado.currency == "BRL"

    payment = _one(rows, "Pagamento")
    assert payment.merchant_raw == "Pagamento recebido"
    assert payment.direction.value == "in"
    assert payment.amount == Decimal("500.00")

    refund = _one(rows, "Estorno")
    assert refund.direction.value == "in"
    assert refund.merchant_raw == 'Estorno de "Loja X"'

    assert _one(rows, "Netflix").amount == Decimal("1234.56")


def test_nubank_account() -> None:
    parser, rows = parse_csv(NUBANK_ACCOUNT_CSV, "BRL")
    assert parser == "nubank_account"
    assert len(rows) == 4

    debit = rows[0]
    # 03/04 is 3 April, not March 4
    assert debit.date == dt.date(2026, 4, 3)
    assert debit.amount == Decimal("45.90")
    assert debit.direction.value == "out"
    assert debit.merchant_raw == "Compra no débito - Mercado Bom"
    assert debit.external_id == "65f0c1a2-0001"

    pix_in = rows[1]
    assert pix_in.direction.value == "in"
    assert pix_in.merchant_raw.startswith("Transferência recebida pelo Pix - Fulano")
    assert rows[2].merchant_raw.startswith("Transferência enviada pelo Pix - Ciclana")
    assert rows[3].merchant_raw == "Pagamento de fatura"
    assert rows[3].direction.value == "out"


# ------------------------------------------------------------------- Inter


def test_inter_account_with_metadata_and_latin1() -> None:
    parser, rows = parse_csv(INTER_ACCOUNT_CSV, "BRL")
    assert parser == "inter"
    assert len(rows) == 4

    pix = rows[0]
    assert pix.date == dt.date(2026, 3, 2)
    assert pix.amount == Decimal("1234.56")
    assert pix.direction.value == "out"
    assert pix.merchant_raw == "Pix enviado - Fulano de Tal"

    salary = rows[2]
    assert salary.date == dt.date(2026, 3, 13)
    assert salary.amount == Decimal("10000.00")
    assert salary.direction.value == "in"

    fatura = rows[3]
    assert fatura.merchant_raw == "Pagamento efetuado - Pagamento de fatura"
    assert fatura.direction.value == "out"


def test_inter_card_invoice() -> None:
    parser, rows = parse_csv(INTER_CARD_CSV, "BRL")
    assert parser == "inter"
    assert len(rows) == 3

    padaria = rows[0]
    assert padaria.date == dt.date(2026, 3, 5)
    assert padaria.amount == Decimal("32.90")
    assert padaria.direction.value == "out"
    assert padaria.merchant_raw == "PADARIA BRASIL"
    assert padaria.bank_category == "RESTAURANTES"
    assert padaria.description == "Compra à vista"

    assert rows[1].amount == Decimal("1234.56")
    assert rows[1].bank_category == "CASA"

    payment = rows[2]
    assert payment.direction.value == "in"
    assert payment.amount == Decimal("2000.00")


# -------------------------------------------------------------------- Itaú


def test_itau_csv_skips_balance_lines() -> None:
    parser, rows = parse_csv(ITAU_CSV, "BRL")
    assert parser == "itau"
    assert [r.merchant_raw for r in rows] == [
        "PIX TRANSF FULANO 02/03",
        "REND PAGO APLIC AUT MAIS",
    ]
    assert rows[0].amount == Decimal("1234.56")
    assert rows[0].direction.value == "out"
    assert rows[1].amount == Decimal("0.37")
    assert rows[1].direction.value == "in"
    assert rows[1].date == dt.date(2026, 3, 13)


def test_itau_txt_without_header() -> None:
    parser, rows = parse_csv(ITAU_TXT_NO_HEADER, "BRL")
    assert parser == "itau"
    assert len(rows) == 3
    assert rows[2].merchant_raw == "ITAU BLACK 3097-5555"
    assert rows[2].amount == Decimal("850.00")
    assert rows[2].direction.value == "out"


# --------------------------------------------------------------------- OFX


def test_ofx_sgml_bank_statement() -> None:
    parser, rows = parse_csv(OFX_SGML_BANK, "BRL")
    assert parser == "ofx"
    assert len(rows) == 3

    pix = rows[0]
    assert pix.date == dt.date(2026, 3, 4)
    assert pix.amount == Decimal("1234.56")
    assert pix.direction.value == "out"
    assert pix.merchant_raw == "PIX TRANSF JOÃO 04/03"  # cp1252 decoded
    assert pix.external_id == "20260304001"
    assert pix.currency == "BRL"

    salary = rows[1]
    assert salary.direction.value == "in"
    assert salary.amount == Decimal("5000.00")
    assert salary.merchant_raw == "SALARIO EMPRESA XYZ"  # MEMO contains NAME

    fatura = rows[2]
    assert fatura.amount == Decimal("812.34")  # decimal comma
    assert fatura.merchant_raw == "ITAU BLACK - PAGAMENTO FATURA"


def test_ofx_xml_credit_card() -> None:
    parser, rows = parse_csv(OFX_XML_CARD, "BRL")
    assert parser == "ofx"
    assert len(rows) == 3

    ifood = rows[0]
    assert ifood.date == dt.date(2026, 3, 6)
    assert ifood.amount == Decimal("89.90")
    assert ifood.direction.value == "out"  # purchase
    assert ifood.merchant_raw == "IFOOD *Restaurante"
    assert ifood.external_id == "cc-0001"

    payment = rows[1]
    assert payment.direction.value == "in"
    assert payment.merchant_raw == "Pagamento recebido"

    assert rows[2].merchant_raw == "AMAZON - Livros & Cia - Parcela 1/2"


def test_ofx_is_detected_by_content_even_when_itau_is_chosen() -> None:
    parser, rows = parse_csv(OFX_SGML_BANK, "BRL", "itau")
    assert parser == "ofx"
    assert len(rows) == 3


def test_ofx_takes_currency_from_the_statement() -> None:
    usd = OFX_XML_CARD.replace(b"<CURDEF>BRL", b"<CURDEF>USD")
    _, rows = parse_csv(usd, "BRL")
    assert {r.currency for r in rows} == {"USD"}


def test_ofx_repeated_fitid_keeps_only_the_first() -> None:
    twice = OFX_XML_CARD.replace(b"cc-0003", b"cc-0001")
    _, rows = parse_csv(twice, "BRL")
    assert [r.external_id for r in rows] == ["cc-0001", "cc-0002", None]


def test_ofx_chosen_for_a_csv_is_an_error() -> None:
    with pytest.raises(ParseError):
        parse_csv(NUBANK_CARD_CSV, "BRL", "ofx")


# ----------------------------------------------------------------- generic


def test_generic_reads_portuguese_headers_and_latin1() -> None:
    parser, rows = parse_csv(GENERIC_BR_CSV, "BRL")
    assert parser == "generic"
    assert len(rows) == 3

    drogaria = rows[0]
    assert drogaria.date == dt.date(2026, 4, 3)
    assert drogaria.amount == Decimal("1234.56")
    assert drogaria.direction.value == "out"
    assert drogaria.merchant_raw == "Drogaria São Paulo"
    assert drogaria.bank_category == "Saúde"

    assert rows[1].direction.value == "in"
    assert rows[1].amount == Decimal("500.00")
    assert rows[2].amount == Decimal("10.00")  # "10,00-"
    assert rows[2].direction.value == "out"


def test_generic_infers_day_first_from_the_file_even_for_usd() -> None:
    csv = b"Date,Description,Amount\n03/04/2026,A,-1.00\n25/04/2026,B,-2.00\n"
    _, rows = parse_csv(csv, "USD")
    assert rows[0].date == dt.date(2026, 4, 3)


def test_generic_ambiguous_dates_follow_the_currency() -> None:
    csv = b"Date,Description,Amount\n03/04/2026,A,-1.00\n"
    _, usd = parse_csv(csv, "USD")
    assert usd[0].date == dt.date(2026, 3, 4)
    _, brl = parse_csv(csv, "BRL")
    assert brl[0].date == dt.date(2026, 4, 3)


def test_generic_portuguese_with_comma_delimiter_and_identificador() -> None:
    csv = (
        "data,descrição,valor,identificador\n"
        '15/04/2026,Padaria,"-1.234,56",abc-1\n'
    ).encode()
    _, rows = parse_csv(csv, "BRL")
    assert rows[0].amount == Decimal("1234.56")
    assert rows[0].external_id == "abc-1"
    assert rows[0].merchant_raw == "Padaria"


@pytest.mark.parametrize(
    ("name", "content"),
    [
        ("nubank_card", NUBANK_CARD_CSV),
        ("nubank_account", NUBANK_ACCOUNT_CSV),
        ("inter", INTER_ACCOUNT_CSV),
        ("inter", INTER_CARD_CSV),
        ("itau", ITAU_CSV),
        ("itau", ITAU_TXT_NO_HEADER),
    ],
)
def test_explicit_parser_name_works(name: str, content: bytes) -> None:
    parser, rows = parse_csv(content, "BRL", name)
    assert parser == name
    assert rows


# --------------------------------------------------------------------- API


@pytest.fixture
def nubank_card(db: Session) -> Account:
    a = Account(
        name="Nubank",
        institution="Nubank",
        kind=AccountKind.credit_card,
        currency=Currency.BRL,
        opening_balance=Decimal("0.00"),
        opening_date=dt.date(2026, 1, 1),
    )
    db.add(a)
    db.flush()
    return a


def _upload(client, url, account, content, filename="nubank.csv"):
    return client.post(
        url,
        data={"account_id": account.id},
        files={"file": (filename, content, "text/csv")},
    )


def test_nubank_card_preview_and_commit(
    api_client: TestClient, auth_headers: dict, nubank_card: Account, db: Session
) -> None:
    api_client.headers.update(auth_headers)
    resp = _upload(api_client, "/api/imports/preview", nubank_card, NUBANK_CARD_CSV)
    assert resp.status_code == 200, resp.text
    preview = resp.json()
    assert preview["parser"] == "nubank_card"
    assert len(preview["rows"]) == 5
    payment = next(
        r for r in preview["rows"] if r["merchant_raw"] == "Pagamento recebido"
    )
    assert payment["status"] == "card_payment"
    assert payment["direction"] == "in"
    mercado = next(r for r in preview["rows"] if r["merchant_raw"] == "Mercado Bom")
    assert mercado["direction"] == "out"
    assert preview["summary"]["card_payment"] == 1

    resp = _upload(api_client, "/api/imports/commit", nubank_card, NUBANK_CARD_CSV)
    assert resp.status_code == 200, resp.text
    assert resp.json()["imported_count"] == 5

    paid = db.query(Transaction).filter_by(merchant_raw="Pagamento recebido").one()
    assert paid.kind == TransactionKind.transfer
    bought = db.query(Transaction).filter_by(merchant_raw="Mercado Bom").one()
    assert bought.currency == "BRL"
    assert bought.amount == Decimal("123.45")

    again = _upload(api_client, "/api/imports/commit", nubank_card, NUBANK_CARD_CSV)
    assert again.json()["imported_count"] == 0


def test_ofx_upload_through_the_api(
    api_client: TestClient, auth_headers: dict, nubank_card: Account
) -> None:
    api_client.headers.update(auth_headers)
    resp = _upload(
        api_client, "/api/imports/preview", nubank_card, OFX_XML_CARD, "fatura.ofx"
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["parser"] == "ofx"
    assert len(body["rows"]) == 3


# ------------------------------------------------- generic file on a card


def _rows(*signs: str):
    import datetime as dt
    from decimal import Decimal

    from backend.importers.base import ParsedRow
    from backend.models.enums import TransactionDirection

    return [
        ParsedRow(
            date=dt.date(2026, 12, i + 1),
            amount=Decimal("10.00"),
            direction=TransactionDirection.in_ if s == "+" else TransactionDirection.out,
            currency="BRL",
            merchant_raw=f"LOJA {i}",
        )
        for i, s in enumerate(signs)
    ]


def _account(kind):
    from backend.models.account import Account

    return Account(name="x", kind=kind)


def test_generic_card_with_positive_purchases_is_flipped() -> None:
    from backend.models.enums import AccountKind
    from backend.services.imports import _fix_generic_card_signs

    # Purchases positive (read as "in"), one payment negative.
    rows = _rows("+", "+", "+", "-")
    _fix_generic_card_signs(_account(AccountKind.credit_card), "generic", rows)
    assert [r.direction.value for r in rows] == ["out", "out", "out", "in"]


def test_generic_card_already_negative_is_left_alone() -> None:
    from backend.models.enums import AccountKind
    from backend.services.imports import _fix_generic_card_signs

    rows = _rows("-", "-", "-", "+")
    _fix_generic_card_signs(_account(AccountKind.credit_card), "generic", rows)
    assert [r.direction.value for r in rows] == ["out", "out", "out", "in"]


def test_only_generic_files_on_cards_are_touched() -> None:
    from backend.models.enums import AccountKind
    from backend.services.imports import _fix_generic_card_signs

    rows = _rows("+", "+", "-")
    _fix_generic_card_signs(_account(AccountKind.checking), "generic", rows)
    assert [r.direction.value for r in rows] == ["in", "in", "out"]
    _fix_generic_card_signs(_account(AccountKind.credit_card), "nubank_card", rows)
    assert [r.direction.value for r in rows] == ["in", "in", "out"]
