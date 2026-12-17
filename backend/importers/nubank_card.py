"""Nubank credit card CSV (app -> Fatura -> Exportar).

    date,title,amount
    2026-03-02,Mercado Bom,123.45
    2026-03-10,Pagamento recebido,-500.00

ISO dates, dot decimals. A **purchase is positive**; a bill payment or an
"Estorno" is negative. Older exports carry a ``category`` column too.
"""

from backend.importers.base import (
    ParsedRow,
    infer_decimal,
    normalized,
    parse_amount_locale,
    parse_date,
    pick_column,
    signed_to_row,
)

name = "nubank_card"


def sniff(header: list[str]) -> bool:
    cols = normalized(header)
    return {"date", "title", "amount"} <= cols and "description" not in cols


def parse(
    rows: list[dict[str, str]], currency: str, header: list[str] | None = None
) -> list[ParsedRow]:
    header = header or (list(rows[0]) if rows else [])
    date_col = pick_column(header, ("date",))
    title_col = pick_column(header, ("title",))
    amount_col = pick_column(header, ("amount",))
    category_col = pick_column(header, ("category",))
    if not date_col or not amount_col:
        return []

    decimal = infer_decimal([r.get(amount_col, "") for r in rows], ".")
    out: list[ParsedRow] = []
    for row in rows:
        date_raw = row.get(date_col, "").strip()
        amount_raw = row.get(amount_col, "").strip()
        if not date_raw or not amount_raw:
            continue
        out.append(
            signed_to_row(
                date=parse_date(date_raw, dayfirst=True),
                signed_amount=parse_amount_locale(amount_raw, decimal),
                currency=currency,
                merchant_raw=row.get(title_col, "") if title_col else "",
                outflow_is_negative=False,  # purchases are positive
                bank_category=row.get(category_col, "") if category_col else "",
            )
        )
    return out
