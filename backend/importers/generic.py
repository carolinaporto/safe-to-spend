"""Fallback parser for any CSV with recognisable date / amount / description
columns, in English or Portuguese. Matches column names case- and
accent-insensitively and by common aliases.

Number and date formats are read off the file itself: the decimal separator
from the amount column (``1,234.56`` vs ``1.234,56``), the day/month order
from the dates (a first part over 12 means dd/mm, a second part over 12
means mm/dd). When the file doesn't say, a BRL account means Brazilian
formats, anything else US ones.
"""

from backend.importers.base import (
    ParsedRow,
    infer_dayfirst,
    infer_decimal,
    parse_amount_locale,
    parse_date,
    pick_column,
    signed_to_row,
)

name = "generic"

_DATE = (
    "date",
    "transaction date",
    "posted date",
    "posting date",
    "time",
    "data",
    "data lancamento",
    "data de lancamento",
    "data da compra",
    "data da transacao",
    "data movimento",
    "data do lancamento",
)
_AMOUNT = (
    "amount",
    "value",
    "debit/credit",
    "amount (usd)",
    "valor",
    "valor (r$)",
    "valor r$",
    "valor em r$",
    "valor (brl)",
    "quantia",
)
_MERCHANT = (
    "description",
    "merchant",
    "name",
    "details",
    "memo",
    "narrative",
    "title",
    "descricao",
    "estabelecimento",
    "historico",
    "titulo",
    "lancamento",
)
_CURRENCY = ("currency", "ccy", "currency code", "moeda")
_ID = ("id", "transaction id", "reference", "ref", "identificador")
_CATEGORY = ("category", "categoria")


def sniff(header: list[str]) -> bool:
    return bool(pick_column(header, _DATE) and pick_column(header, _AMOUNT))


def parse(
    rows: list[dict[str, str]], currency: str, header: list[str] | None = None
) -> list[ParsedRow]:
    header = header or (list(rows[0].keys()) if rows else [])
    date_col = pick_column(header, _DATE)
    amount_col = pick_column(header, _AMOUNT)
    merchant_col = pick_column(header, _MERCHANT)
    currency_col = pick_column(header, _CURRENCY)
    id_col = pick_column(header, _ID)
    category_col = pick_column(header, _CATEGORY)
    if not date_col or not amount_col:
        return []

    brazilian = currency.upper() == "BRL"
    dayfirst = infer_dayfirst([r.get(date_col, "") for r in rows], brazilian)
    decimal = infer_decimal(
        [r.get(amount_col, "") for r in rows], "," if brazilian else "."
    )

    out: list[ParsedRow] = []
    for row in rows:
        if not row.get(amount_col, "").strip() or not row.get(date_col, "").strip():
            continue
        out.append(
            signed_to_row(
                date=parse_date(row[date_col], dayfirst=dayfirst),
                signed_amount=parse_amount_locale(row[amount_col], decimal),
                currency=(
                    (row.get(currency_col) or currency).strip().upper()
                    if currency_col
                    else currency
                ),
                merchant_raw=row.get(merchant_col, "") if merchant_col else "",
                external_id=row.get(id_col) if id_col else None,
                bank_category=row.get(category_col, "") if category_col else "",
            )
        )
    return out
