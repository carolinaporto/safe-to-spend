"""OFX statements — any bank, bank account or credit card.

Handles both OFX 1.x (SGML: ``OFXHEADER:100`` header lines, leaf tags with
no closing tag, usually Windows-1252) and OFX 2.x (XML). A small tolerant
tokenizer instead of a dependency: only the statement transactions matter.

For each ``<STMTTRN>`` inside ``BANKMSGSRSV1/STMTRS`` or
``CREDITCARDMSGSRSV1/CCSTMTRS``:

- ``DTPOSTED`` (``YYYYMMDD[HHMMSS[.XXX]][[-3:BRT]]``) -> date
- ``TRNAMT`` signed; in both bank and card statements negative is money
  out / a purchase
- ``FITID`` -> external_id
- ``NAME`` / ``MEMO`` -> merchant (the more informative one, or both)
- the statement's ``CURDEF`` -> currency (else the account's)
"""

import datetime as dt
import html
import re
from decimal import Decimal

from backend.importers.base import (
    ParsedRow,
    ParseError,
    parse_amount_locale,
    signed_to_row,
)

name = "ofx"

_OFX_MARKER = re.compile(r"OFXHEADER|<OFX[\s>]", re.IGNORECASE)
_TAG = re.compile(r"<(/?)([A-Za-z0-9_.]+)[^>]*>([^<]*)")
_CHARSET = re.compile(rb"CHARSET:\s*([A-Za-z0-9_-]+)", re.IGNORECASE)
_XML_ENCODING = re.compile(rb"encoding=[\"']([A-Za-z0-9_-]+)[\"']", re.IGNORECASE)
_ENCODING = re.compile(rb"ENCODING:\s*([A-Za-z0-9_-]+)", re.IGNORECASE)
_STATEMENTS = {"STMTRS", "CCSTMTRS"}


def looks_like_ofx(content: bytes) -> bool:
    head = content[:4096].decode("latin-1")
    return bool(_OFX_MARKER.search(head))


def _decode(content: bytes) -> str:
    """Honour the declared encoding; otherwise UTF-8, then Windows-1252."""
    head = content[:1024]
    declared: str | None = None
    m = _XML_ENCODING.search(head)
    if m:
        declared = m.group(1).decode()
    else:
        enc = _ENCODING.search(head)
        charset = _CHARSET.search(head)
        if enc and enc.group(1).decode().upper().replace("-", "") == "UTF8":
            declared = "utf-8"
        elif charset:
            cs = charset.group(1).decode().upper()
            if cs in ("1252", "CP1252", "WINDOWS-1252"):
                declared = "cp1252"
            elif "8859" in cs:
                declared = "latin-1"
        # USASCII + CHARSET:NONE / 8859-1 fall through to sniffing.
    if declared:
        try:
            return content.decode(declared)
        except (LookupError, UnicodeDecodeError):
            pass
    try:
        return content.decode("utf-8-sig")
    except UnicodeDecodeError:
        return content.decode("cp1252", errors="replace")


def _date(raw: str) -> dt.date:
    digits = raw.strip()[:8]
    try:
        return dt.datetime.strptime(digits, "%Y%m%d").date()
    except ValueError as exc:
        raise ParseError(f"bad OFX date: {raw!r}") from exc


def _amount(raw: str) -> Decimal:
    text = raw.strip()
    # Some Brazilian banks write TRNAMT with a decimal comma ("-50,00").
    decimal = "," if ("," in text and "." not in text) or re.search(
        r"\.\d{3},\d{1,2}$", text
    ) else "."
    return parse_amount_locale(text, decimal)


def _merchant(name_: str, memo: str) -> str:
    n, m = " ".join(name_.split()), " ".join(memo.split())
    if not n or not m:
        return n or m
    nl, ml = n.lower(), m.lower()
    if nl == ml or nl in ml:
        return m
    if ml in nl:
        return n
    return f"{n} - {m}"


def _transactions(text: str) -> list[tuple[dict[str, str], str | None]]:
    """(fields of each STMTTRN, CURDEF of its statement)."""
    found: list[tuple[dict[str, str], str | None]] = []
    curdef: str | None = None
    current: dict[str, str] | None = None
    for m in _TAG.finditer(text):
        closing, tag, value = m.group(1) == "/", m.group(2).upper(), m.group(3)
        if tag in _STATEMENTS and not closing:
            curdef = None
        elif tag == "STMTTRN":
            if current is not None:
                found.append((current, curdef))
            current = None if closing else {}
        elif tag in ("BANKTRANLIST", "STMTRS", "CCSTMTRS") and closing:
            if current is not None:
                found.append((current, curdef))
                current = None
        elif not closing:
            value = html.unescape(value).strip()
            if tag == "CURDEF" and value:
                curdef = value.upper()
            elif current is not None and value and tag not in current:
                current[tag] = value
    if current is not None:
        found.append((current, curdef))
    return found


def parse_ofx(content: bytes, currency: str) -> list[ParsedRow]:
    if not looks_like_ofx(content):
        raise ParseError("not an OFX file")
    text = _decode(content)
    start = text.upper().find("<OFX")
    body = text[start:] if start >= 0 else text

    out: list[ParsedRow] = []
    for fields, curdef in _transactions(body):
        when = fields.get("DTPOSTED") or fields.get("DTUSER")
        amount = fields.get("TRNAMT")
        if not when or not amount:
            continue
        out.append(
            signed_to_row(
                date=_date(when),
                signed_amount=_amount(amount),
                currency=curdef or currency,
                merchant_raw=_merchant(
                    fields.get("NAME", ""), fields.get("MEMO", "")
                ),
                external_id=fields.get("FITID"),
            )
        )
    return out
