"""Nubank checking account CSV (app -> Extrato -> Exportar).

    Data,Valor,Identificador,Descrição
    02/03/2026,-45.90,65f0c1a2-...,Compra no débito - Mercado Bom
    05/03/2026,1500.00,65f0c1a3-...,Transferência recebida pelo Pix - Fulano

dd/mm/yyyy dates, signed dot-decimal values (negative = money out). The
``Identificador`` is unique per transaction, so it dedupes re-imports.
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

name = "nubank_account"


def sniff(header: list[str]) -> bool:
    return {"data", "valor", "identificador", "descricao"} <= normalized(header)


def parse(
    rows: list[dict[str, str]], currency: str, header: list[str] | None = None
) -> list[ParsedRow]:
    header = header or (list(rows[0]) if rows else [])
    date_col = pick_column(header, ("data",))
    amount_col = pick_column(header, ("valor",))
    id_col = pick_column(header, ("identificador",))
    desc_col = pick_column(header, ("descricao",))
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
                merchant_raw=row.get(desc_col, "") if desc_col else "",
                external_id=(row.get(id_col) or "").strip() if id_col else None,
            )
        )
    return out
