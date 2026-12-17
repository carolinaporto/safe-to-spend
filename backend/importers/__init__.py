"""Statement import parsers. ``parse_csv`` picks a parser and returns shared
rows. Despite the name it also reads OFX, recognised by content."""

from backend.importers import (
    amex,
    chase,
    generic,
    inter,
    itau,
    nubank_account,
    nubank_card,
    ofx,
    wise,
)
from backend.importers.base import (
    ParsedRow,
    ParseError,
    decode,
    read_rows,
    read_table,
    rows_to_dicts,
)

_PARSERS = {
    p.name: p
    for p in (
        chase,
        amex,
        wise,
        nubank_card,
        nubank_account,
        inter,
        itau,
        generic,
    )
}
PARSER_NAMES: list[str] = [*_PARSERS, ofx.name]

# Try the specific institutions before the permissive generic parser. The
# Brazilian ones look for column names (title, Identificador, Lançamento...)
# that the US exports never have, so the order between the groups is safe.
_DETECT_ORDER = (
    "wise",
    "amex",
    "chase",
    "nubank_card",
    "nubank_account",
    "inter",
    "itau",
)
# How far down to look for the header (Inter puts account metadata first).
_HEADER_SCAN = 30


def detect_parser(header: list[str]) -> str:
    for name in _DETECT_ORDER:
        if _PARSERS[name].sniff(header):
            return name
    return "generic"


def _locate(
    table: list[list[str]], wanted: str | None
) -> tuple[str, list[str], list[list[str]]]:
    """(parser, header, data rows). The header is the first of the leading
    rows a specific parser recognises (or ``wanted``'s, when given); failing
    that, a headerless Itaú file, the first row generic can read, or row 0."""
    scan = table[:_HEADER_SCAN]
    names = (wanted,) if wanted else _DETECT_ORDER
    for i, row in enumerate(scan):
        header = [h.strip() for h in row]
        for name in names:
            if name != "generic" and _PARSERS[name].sniff(header):
                return name, header, table[i + 1 :]
    if wanted in (None, "itau") and itau.sniff_headerless(table):
        return "itau", list(itau.HEADER), table
    for i, row in enumerate(scan):
        header = [h.strip() for h in row]
        if generic.sniff(header):
            return wanted or "generic", header, table[i + 1 :]
    return wanted or "generic", [h.strip() for h in table[0]], table[1:]


def _dedupe_external_ids(rows: list[ParsedRow]) -> list[ParsedRow]:
    """An id must be unique per account; some banks (Itaú OFX, notably)
    repeat a FITID within one file. Keep the first, drop the id from the rest
    so they fall back to the content key."""
    seen: set[str] = set()
    for row in rows:
        if row.external_id is None:
            continue
        if row.external_id in seen:
            row.external_id = None
        else:
            seen.add(row.external_id)
    return rows


def parse_csv(
    content: bytes, currency: str, parser_name: str | None = None
) -> tuple[str, list[ParsedRow]]:
    if parser_name and parser_name not in PARSER_NAMES:
        raise ParseError(f"unknown parser: {parser_name!r}")

    # OFX by content, whatever the filename or chosen bank (Itaú's usual
    # export is OFX).
    if ofx.looks_like_ofx(content):
        return ofx.name, _dedupe_external_ids(ofx.parse_ofx(content, currency))
    if parser_name == ofx.name:
        raise ParseError("not an OFX file")

    table = read_table(decode(content))
    if not table:
        raise ParseError("empty file")
    name, header, body = _locate(table, parser_name)
    rows = rows_to_dicts(header, body)
    parsed = _PARSERS[name].parse(rows, currency, header)
    return name, _dedupe_external_ids(parsed)


__all__ = [
    "ParsedRow",
    "ParseError",
    "PARSER_NAMES",
    "detect_parser",
    "parse_csv",
    "read_rows",
]
