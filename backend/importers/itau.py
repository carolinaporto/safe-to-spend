"""Itaú CSV/TXT statement.

Itaú mostly exports OFX (handled by the ``ofx`` parser, which ``parse_csv``
picks for any OFX content). Its CSV/TXT export is ``;``-separated,
``data;lançamento;valor``, dd/mm/yyyy, Brazilian signed numbers — with a
header line, or (in the older "Salvar como TXT/CSV") without one::

    02/03/2026;PIX TRANSF FULANO 02/03;-1.234,56
    05/03/2026;REND PAGO APLIC AUT MAIS;0,37

Balance lines ("SALDO ANTERIOR", "SALDO DO DIA", "S A L D O") aren't
transactions and are skipped.
"""

import re

from backend.importers.base import (
    ParsedRow,
    norm_header,
    normalized,
    parse_br_amount,
    parse_date,
    pick_column,
    signed_to_row,
)

name = "itau"

HEADER = ["data", "lançamento", "valor"]

_DATE = re.compile(r"^\s*\d{2}/\d{2}/\d{4}\s*$")
_BR_AMOUNT = re.compile(r"^\s*-?\s*(R\$)?\s*-?[\d.]+,\d{2}-?\s*$")


def sniff(header: list[str]) -> bool:
    cols = normalized(header)
    return {"data", "lancamento", "valor"} <= cols and not (
        {"categoria", "tipo"} & cols
    )


def sniff_headerless(rows: list[list[str]]) -> bool:
    """Every row is ``dd/mm/yyyy;text;-1.234,56`` (three cells)."""
    sample = rows[:20]
    return bool(sample) and all(
        len(r) == 3
        and _DATE.match(r[0])
        and (_BR_AMOUNT.match(r[2]) or (not r[2].strip() and _is_balance(r[1])))
        for r in sample
    )


def _is_balance(text: str) -> bool:
    return norm_header(text).replace(" ", "").startswith("saldo")


def parse(
    rows: list[dict[str, str]], currency: str, header: list[str] | None = None
) -> list[ParsedRow]:
    header = header or (list(rows[0]) if rows else [])
    date_col = pick_column(header, ("data",))
    desc_col = pick_column(header, ("lancamento", "historico", "descricao"))
    amount_col = pick_column(header, ("valor",))
    if not date_col or not amount_col:
        return []

    out: list[ParsedRow] = []
    for row in rows:
        date_raw = row.get(date_col, "").strip()
        amount_raw = row.get(amount_col, "").strip()
        merchant = row.get(desc_col, "") if desc_col else ""
        if not date_raw or not amount_raw or _is_balance(merchant):
            continue
        out.append(
            signed_to_row(
                date=parse_date(date_raw, dayfirst=True),
                signed_amount=parse_br_amount(amount_raw),
                currency=currency,
                merchant_raw=merchant,
            )
        )
    return out
