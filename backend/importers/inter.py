"""Banco Inter CSV — the account statement and the card invoice.

Account statement (Extrato -> Exportar CSV), ``;``-separated, with a few
metadata lines before the header::

    Extrato Conta Corrente
    Conta ;12345678
    Período ;01/03/2026 a 31/03/2026
    Saldo ;5.000,00

    Data Lançamento;Histórico;Descrição;Valor;Saldo
    02/03/2026;Pix enviado ;Fulano de Tal;-1.234,56;3.765,44

Card invoice (Cartão -> Fatura -> Exportar)::

    Data;Lançamento;Categoria;Tipo;Valor
    05/03/2026;PADARIA BRASIL;RESTAURANTES;Compra à vista;R$ 32,90

Brazilian numbers and dd/mm/yyyy dates in both. On the account a negative
value is money out; on the invoice a **purchase is positive** and a payment
or refund negative.
"""

from backend.importers.base import (
    ParsedRow,
    normalized,
    parse_br_amount,
    parse_date,
    pick_column,
    signed_to_row,
)

name = "inter"


def _is_account(cols: set[str]) -> bool:
    return "data lancamento" in cols and "valor" in cols and bool(
        {"historico", "descricao"} & cols
    )


def _is_card(cols: set[str]) -> bool:
    return {"data", "lancamento", "valor"} <= cols and bool(
        {"categoria", "tipo"} & cols
    )


def sniff(header: list[str]) -> bool:
    cols = normalized(header)
    return _is_account(cols) or _is_card(cols)


def _merchant(historico: str, descricao: str) -> str:
    h, d = historico.strip(), descricao.strip()
    if h and d and h.lower() != d.lower():
        return f"{h} - {d}"
    return h or d


def _parse_account(
    rows: list[dict[str, str]], currency: str, header: list[str]
) -> list[ParsedRow]:
    date_col = pick_column(header, ("data lancamento", "data"))
    amount_col = pick_column(header, ("valor",))
    hist_col = pick_column(header, ("historico",))
    desc_col = pick_column(header, ("descricao",))
    out: list[ParsedRow] = []
    for row in rows:
        date_raw = row.get(date_col or "", "").strip()
        amount_raw = row.get(amount_col or "", "").strip()
        if not date_raw or not amount_raw:
            continue
        out.append(
            signed_to_row(
                date=parse_date(date_raw, dayfirst=True),
                signed_amount=parse_br_amount(amount_raw),
                currency=currency,
                merchant_raw=_merchant(
                    row.get(hist_col, "") if hist_col else "",
                    row.get(desc_col, "") if desc_col else "",
                ),
            )
        )
    return out


def _parse_card(
    rows: list[dict[str, str]], currency: str, header: list[str]
) -> list[ParsedRow]:
    date_col = pick_column(header, ("data",))
    amount_col = pick_column(header, ("valor",))
    merchant_col = pick_column(header, ("lancamento", "descricao"))
    category_col = pick_column(header, ("categoria",))
    type_col = pick_column(header, ("tipo",))
    out: list[ParsedRow] = []
    for row in rows:
        date_raw = row.get(date_col or "", "").strip()
        amount_raw = row.get(amount_col or "", "").strip()
        if not date_raw or not amount_raw:
            continue
        out.append(
            signed_to_row(
                date=parse_date(date_raw, dayfirst=True),
                signed_amount=parse_br_amount(amount_raw),
                currency=currency,
                merchant_raw=row.get(merchant_col, "") if merchant_col else "",
                outflow_is_negative=False,  # purchases are positive
                description=row.get(type_col, "") if type_col else "",
                bank_category=row.get(category_col, "") if category_col else "",
            )
        )
    return out


def parse(
    rows: list[dict[str, str]], currency: str, header: list[str] | None = None
) -> list[ParsedRow]:
    header = header or (list(rows[0]) if rows else [])
    cols = normalized(header)
    if _is_account(cols):
        return _parse_account(rows, currency, header)
    if _is_card(cols):
        return _parse_card(rows, currency, header)
    return []
