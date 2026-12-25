"""Wise, read-only, with a personal API token.

Since PSD2, Wise refuses balance statements to personal tokens (they need a
strong-customer-authentication step that personal accounts can no longer
complete over the API). The activity feed has no such step, so this reads
that: the same list the Wise app shows, one entry per card payment,
transfer, cashback or conversion.

Each activity's amount comes as display text ("12.50 USD", or
"<positive>+ 1,234.56 USD</positive>" for money in). It is read digit by
digit into a Decimal, never through a float, and anything that doesn't look
exactly like that is refused rather than guessed.
"""

from __future__ import annotations

import datetime as dt
import html
import re
from collections import Counter
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from zoneinfo import ZoneInfo

import httpx

from backend.config import get_settings
from backend.importers.base import ParsedRow
from backend.models.enums import TransactionDirection
from backend.money import money

PROVIDER = "wise"
PAGE_SIZE = 100
MAX_PAGES = 40  # 4,000 activities: more than a year for a heavy user
_TIMEOUT = 20.0

# Not money moving: a card check is a zero-value authorisation test.
_IGNORED_TYPES = {"CARD_CHECK"}
# A conversion between two of the user's own Wise balances. It isn't spending
# or income, and importing one side would leave the other balance wrong, so
# conversions stay in Transfers, where both legs are recorded together.
_CONVERSION_TYPES = {"INTERBALANCE"}


class WiseError(Exception):
    """Wise refused the token (``unauthorized``) or couldn't be reached
    (``unavailable``)."""

    def __init__(self, code: str, detail: str = "") -> None:
        super().__init__(detail or code)
        self.code = code


@dataclass
class FetchResult:
    rows: list[ParsedRow] = field(default_factory=list)
    # Why activities were left out, for the screen: other_currency,
    # conversion, pending, cancelled, unreadable.
    skipped: Counter[str] = field(default_factory=Counter)


# ------------------------------------------------------------------ HTTP

def _client(token: str) -> httpx.Client:
    return httpx.Client(
        base_url=get_settings().wise_api_url,
        headers={"Authorization": f"Bearer {token}"},
        timeout=_TIMEOUT,
    )


def _get(client: httpx.Client, path: str, **params: object) -> object:
    try:
        r = client.get(path, params=params or None)
    except httpx.HTTPError as exc:
        raise WiseError("unavailable", type(exc).__name__) from exc
    if r.status_code in (401, 403):
        raise WiseError("unauthorized", str(r.status_code))
    if r.status_code != 200:
        raise WiseError("unavailable", str(r.status_code))
    try:
        return r.json()
    except ValueError as exc:
        raise WiseError("unavailable", "not JSON") from exc


def _personal_profile_id(client: httpx.Client) -> int:
    profiles = _get(client, "/v2/profiles")
    if not isinstance(profiles, list) or not profiles:
        raise WiseError("unauthorized", "no profile")
    personal = [p for p in profiles if p.get("type") == "PERSONAL"]
    return int((personal or profiles)[0]["id"])


def check_token(token: str) -> None:
    """Raise ``WiseError`` unless the token can read a profile."""
    with _client(token) as client:
        _personal_profile_id(client)


def _iso(when: dt.datetime) -> str:
    return when.astimezone(dt.UTC).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def fetch_activities(
    token: str, since: dt.datetime, until: dt.datetime
) -> list[dict]:
    """Every activity created in [since, until), oldest first."""
    out: list[dict] = []
    with _client(token) as client:
        profile = _personal_profile_id(client)
        cursor: str | None = None
        for _ in range(MAX_PAGES):
            params: dict[str, object] = {
                "size": PAGE_SIZE,
                "since": _iso(since),
                "until": _iso(until),
            }
            if cursor:
                params["nextCursor"] = cursor
            page = _get(client, f"/v1/profiles/{profile}/activities", **params)
            if not isinstance(page, dict):
                raise WiseError("unavailable", "unexpected activities shape")
            items = page.get("activities") or []
            out.extend(items)
            cursor = page.get("cursor")
            if not cursor or not items:
                break
    # The API's own date filter is a convenience; the window is enforced here.
    kept = []
    for a in out:
        created = created_at(a)
        if created is not None and since <= created < until:
            kept.append(a)
    kept.sort(key=lambda a: a["createdOn"])
    return kept


# --------------------------------------------------------------- parsing

_TAGS = re.compile(r"<[^>]+>")
_AMOUNT = re.compile(
    r"(?P<sign>[+\-−]?)\s*(?P<num>\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)"
    r"\s+(?P<ccy>[A-Z]{3})"
)


class UnreadableAmount(ValueError):
    pass


def _text(raw: str | None) -> str:
    return html.unescape(_TAGS.sub("", raw or "")).strip()


def parse_amount(raw: str) -> tuple[Decimal, str, bool]:
    """(amount > 0, currency, is_money_in) from Wise's display text."""
    positive_tag = "<positive>" in (raw or "")
    negative_tag = "<negative>" in (raw or "")
    plain = _text(raw)
    m = _AMOUNT.fullmatch(plain)
    if not m:
        raise UnreadableAmount(plain)
    try:
        amount = Decimal(m["num"].replace(",", ""))
    except InvalidOperation as exc:
        raise UnreadableAmount(plain) from exc
    if negative_tag or m["sign"] in ("-", "−"):
        money_in = False
    else:
        money_in = positive_tag or m["sign"] == "+"
    return amount, m["ccy"], money_in


def created_at(activity: dict) -> dt.datetime | None:
    raw = activity.get("createdOn")
    if not raw:
        return None
    try:
        return dt.datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None


def to_rows(activities: list[dict], currency: str, tz: str | None) -> FetchResult:
    """The activities that moved money in ``currency``, as import rows.
    Dates are the user's calendar day (a 22h purchase in Brazil is already
    tomorrow in UTC)."""
    zone = ZoneInfo(tz) if tz else dt.UTC
    acct = currency.upper()
    result = FetchResult()
    for a in activities:
        kind = (a.get("type") or "").upper()
        status = (a.get("status") or "").upper()
        if kind in _IGNORED_TYPES:
            continue
        if status != "COMPLETED":
            result.skipped["cancelled" if status == "CANCELLED" else "pending"] += 1
            continue
        if _text(a.get("description")).lower() == "pending":
            result.skipped["pending"] += 1
            continue
        try:
            amount, ccy, money_in = parse_amount(a.get("primaryAmount") or "")
        except UnreadableAmount:
            result.skipped["unreadable"] += 1
            continue
        if ccy != acct:
            result.skipped["other_currency"] += 1
            continue
        if kind in _CONVERSION_TYPES:
            result.skipped["conversion"] += 1
            continue
        created = created_at(a)
        if created is None or amount <= 0:
            result.skipped["unreadable"] += 1
            continue
        result.rows.append(
            ParsedRow(
                date=created.astimezone(zone).date(),
                amount=money(amount),
                direction=(
                    TransactionDirection.in_ if money_in else TransactionDirection.out
                ),
                currency=acct,
                merchant_raw=_text(a.get("title"))[:255],
                description=_text(a.get("description"))[:255],
                external_id=f"wise:{a['id']}" if a.get("id") else None,
            )
        )
    return result
