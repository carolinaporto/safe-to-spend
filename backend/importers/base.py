"""Per-institution CSV parsers mapping to one shared row shape (spec 5)."""

import csv
import datetime as dt
import hashlib
import io
import re
import unicodedata
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation

from backend.models.enums import TransactionDirection
from backend.money import money


@dataclass
class ParsedRow:
    date: dt.date
    amount: Decimal  # always positive, in ``currency``
    direction: TransactionDirection
    currency: str
    merchant_raw: str
    description: str = ""
    external_id: str | None = None
    tags: list[str] = field(default_factory=list)
    # The bank's own label for the purchase ("Groceries", "Food & Drink"),
    # when the export has one. Only a hint for categorising.
    bank_category: str = ""
    # The bank itself says this moved money between the user's own accounts
    # (the Wise API: a send to her own name, a top-up of the balance).
    own_transfer: bool = False

    def dedupe_key(self) -> str:
        """Hash of (date, amount, merchant, currency) — the spec's dedupe tuple
        minus account_id (callers scope by account). Also the stable id used to
        carry preview edits into the commit."""
        return content_key(
            self.date, self.amount, self.merchant_raw, self.currency
        )


def content_key(
    date: dt.date, amount: Decimal, merchant_raw: str, currency: str
) -> str:
    parts = (
        date.isoformat(),
        format(amount, "f"),
        (merchant_raw or "").strip().upper(),
        currency.upper(),
    )
    return hashlib.sha256("|".join(parts).encode()).hexdigest()[:20]


class ParseError(ValueError):
    pass


# ---------------------------------------------------------------- helpers

def parse_amount(raw: str) -> Decimal:
    cleaned = raw.strip().replace(",", "").replace("$", "").replace("R$", "")
    if cleaned in ("", "-", "--"):
        raise ParseError(f"empty amount: {raw!r}")
    if cleaned.startswith("(") and cleaned.endswith(")"):
        cleaned = "-" + cleaned[1:-1]
    try:
        return Decimal(cleaned)
    except InvalidOperation as exc:
        raise ParseError(f"bad amount: {raw!r}") from exc


_DATE_FORMATS = ("%m/%d/%Y", "%Y-%m-%d", "%m/%d/%y", "%d/%m/%Y", "%d-%m-%Y")
# Day first, for Brazilian (and most non-US) exports: 03/04/2026 is 3 April.
_DAYFIRST_FORMATS = (
    "%d/%m/%Y",
    "%Y-%m-%d",
    "%d/%m/%y",
    "%d-%m-%Y",
    "%d.%m.%Y",
    "%Y/%m/%d",
)
_MONTHFIRST_FORMATS = (
    "%m/%d/%Y",
    "%Y-%m-%d",
    "%m/%d/%y",
    "%m-%d-%Y",
    "%Y/%m/%d",
)


def parse_date(raw: str, dayfirst: bool | None = None) -> dt.date:
    """Parse a statement date.

    ``dayfirst=None`` keeps the historical order (US month-first, then the
    rest) used by the Chase/Amex/Wise parsers; ``True``/``False`` pin the
    order for slash dates.
    """
    value = raw.strip()
    if dayfirst is None:
        formats = _DATE_FORMATS
    else:
        formats = _DAYFIRST_FORMATS if dayfirst else _MONTHFIRST_FORMATS
    candidates = [value]
    # "15/03/2026 10:22" or "2026-03-15T10:22:00" -> also try the date part.
    head = re.split(r"[ T]", value, maxsplit=1)[0]
    if head != value:
        candidates.append(head)
    for candidate in candidates:
        for fmt in formats:
            try:
                return dt.datetime.strptime(candidate, fmt).date()
            except ValueError:
                continue
    # ISO with time
    try:
        return dt.datetime.fromisoformat(value).date()
    except ValueError as exc:
        raise ParseError(f"bad date: {raw!r}") from exc


_SLASH_DATE = re.compile(r"^\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b")


def infer_dayfirst(values: list[str], default: bool) -> bool:
    """Day or month first? Decided by the file itself: a first component over
    12 means dd/mm, a second one over 12 means mm/dd; otherwise ``default``."""
    for value in values:
        m = _SLASH_DATE.match(value or "")
        if not m:
            continue
        first, second = int(m.group(1)), int(m.group(2))
        if first > 12:
            return True
        if second > 12:
            return False
    return default


# --------------------------------------------------- locale-aware amounts

_SYMBOLS = re.compile(r"(R\$|US\$|U\$|\$|€|£|BRL|USD|EUR)", re.IGNORECASE)
_DECIMAL_TAIL = re.compile(r"([.,])\d{1,2}$")


def _clean_amount(raw: str) -> tuple[str, bool]:
    """Strip currency symbols, spaces and sign markers. Returns the bare
    number and whether it was negative."""
    text = _SYMBOLS.sub("", raw or "")
    text = re.sub(r"[\s\u00a0]", "", text)
    negative = False
    if text.startswith("(") and text.endswith(")"):
        negative, text = True, text[1:-1]
    if text.endswith("-"):  # "10,00-"
        negative, text = True, text[:-1]
    if text.startswith("-"):
        negative, text = not negative, text[1:]
    elif text.startswith("+"):
        text = text[1:]
    # "-R$ 10,00" leaves the sign before the symbol; "R$ -10,00" after it.
    if text.startswith("-"):
        negative, text = True, text[1:]
    return text, negative


def infer_decimal(values: list[str], default: str = ".") -> str:
    """Which separator is the decimal one in this column: ``","`` for
    Brazilian ``1.234,56``, ``"."`` for ``1,234.56``. Decided by the values
    whose last separator has one or two digits after it."""
    comma = dot = 0
    for value in values:
        text, _ = _clean_amount(value)
        m = _DECIMAL_TAIL.search(text)
        if not m:
            continue
        if m.group(1) == ",":
            comma += 1
        else:
            dot += 1
    if comma > dot:
        return ","
    if dot > comma:
        return "."
    return default


def parse_amount_locale(raw: str, decimal: str = ".") -> Decimal:
    """Parse ``1.234,56`` / ``R$ 1.234,56`` / ``-R$ 10,00`` / ``10,00-`` /
    ``(10.00)`` given which character is the decimal separator."""
    text, negative = _clean_amount(raw)
    if text in ("", "-", "--"):
        raise ParseError(f"empty amount: {raw!r}")
    thousands = "." if decimal == "," else ","
    text = text.replace(thousands, "").replace(decimal, ".")
    if not re.fullmatch(r"\d+(\.\d+)?|\.\d+", text):
        raise ParseError(f"bad amount: {raw!r}")
    value = Decimal(text)
    return -value if negative else value


def parse_br_amount(raw: str) -> Decimal:
    """Brazilian number: ``-1.234,56``, ``R$ 10,00``."""
    return parse_amount_locale(raw, ",")


def norm_header(text: str) -> str:
    """Lower-case, accent-free, single-spaced column name: "Descrição " ->
    "descricao"."""
    folded = unicodedata.normalize("NFKD", text or "")
    folded = "".join(ch for ch in folded if not unicodedata.combining(ch))
    return " ".join(folded.lower().split())


def signed_to_row(
    *,
    date: dt.date,
    signed_amount: Decimal,
    currency: str,
    merchant_raw: str,
    outflow_is_negative: bool = True,
    description: str = "",
    external_id: str | None = None,
    bank_category: str = "",
) -> ParsedRow:
    """Build a ParsedRow from a signed amount, normalising to positive."""
    is_out = (signed_amount < 0) == outflow_is_negative
    return ParsedRow(
        date=date,
        amount=money(abs(signed_amount)),
        direction=TransactionDirection.out if is_out else TransactionDirection.in_,
        currency=currency,
        merchant_raw=merchant_raw.strip(),
        description=description.strip(),
        external_id=external_id or None,
        bank_category=(bank_category or "").strip(),
    )


def decode(content: bytes) -> str:
    """UTF-8 (with or without BOM) when valid, else Windows-1252 / Latin-1,
    which is what many Brazilian banks export."""
    try:
        return content.decode("utf-8-sig")
    except UnicodeDecodeError:
        pass
    try:
        return content.decode("cp1252")
    except UnicodeDecodeError:
        return content.decode("latin-1")


_DELIMITERS = (",", ";", "\t")


def _split(text: str, delimiter: str) -> list[list[str]]:
    reader = csv.reader(io.StringIO(text), delimiter=delimiter)
    return [r for r in reader if any(cell.strip() for cell in r)]


def read_table(text: str) -> list[list[str]]:
    """Non-empty rows of a delimited file, sniffing ``,`` / ``;`` / tab.

    The delimiter is the one under which most rows agree on one column count
    (of at least two), weighted by that count: ``01/03/2026;Pix;-1.234,56``
    also splits evenly on commas, but into fewer columns. Metadata lines
    before the header ("Extrato Conta Corrente", "Saldo ;...") barely sway
    it. Ties keep the comma.
    """
    best: list[list[str]] = []
    best_score = -1
    for delimiter in _DELIMITERS:
        if delimiter != "," and delimiter not in text:
            continue
        rows = _split(text, delimiter)
        counts: dict[int, int] = {}
        for r in rows:
            if len(r) >= 2:
                counts[len(r)] = counts.get(len(r), 0) + 1
        score = max((n * width for width, n in counts.items()), default=0)
        if score > best_score:
            best, best_score = rows, score
    return best


def rows_to_dicts(
    header: list[str], body: list[list[str]]
) -> list[dict[str, str]]:
    return [
        {header[i]: (r[i] if i < len(r) else "") for i in range(len(header))}
        for r in body
    ]


def read_rows(content: bytes) -> tuple[list[str], list[dict[str, str]]]:
    rows = read_table(decode(content))
    if not rows:
        raise ParseError("empty file")
    header = [h.strip() for h in rows[0]]
    return header, rows_to_dicts(header, rows[1:])


def pick_column(header: list[str], aliases: tuple[str, ...]) -> str | None:
    """The header cell matching the first alias (compared accent- and
    case-insensitively), or None."""
    by_norm: dict[str, str] = {}
    for h in header:
        by_norm.setdefault(norm_header(h), h)
    for alias in aliases:
        if alias in by_norm:
            return by_norm[alias]
    return None


def normalized(header: list[str]) -> set[str]:
    return {norm_header(h) for h in header}
