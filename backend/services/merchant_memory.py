"""Learn categories from the user's own history.

A merchant the user already categorised (and confirmed, so not waiting for
review) gets the same category the next time it shows up, without a rule.
Card statements decorate the same merchant with ids, dates and installment
counters ("UBER *TRIP 8F2K", "NETFLIX.COM 12/03"), so matching happens on a
normalised key that drops those parts.
"""

import re
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.models.enums import TransactionKind
from backend.models.transaction import Transaction

# The winning category must hold at least this share of the merchant's past
# categorised rows, so a merchant the user files in different places stays
# a manual decision.
_MIN_SHARE = 2 / 3


def merchant_key(raw: str | None) -> str:
    """Lower-case, accent-free words of the merchant, without the tokens that
    carry digits (ids, dates, installments) or punctuation."""
    text = unicodedata.normalize("NFKD", raw or "")
    text = "".join(ch for ch in text if not unicodedata.combining(ch)).lower()
    words = re.split(r"[^a-z0-9]+", text)
    return " ".join(w for w in words if w and not any(c.isdigit() for c in w))


@dataclass(frozen=True)
class Learned:
    category_id: int
    merchant_clean: str | None


def learned_categories(db: Session) -> dict[str, Learned]:
    """merchant key -> the category the user consistently gives it."""
    rows = db.execute(
        select(
            Transaction.merchant_raw,
            Transaction.merchant_clean,
            Transaction.category_id,
        )
        .where(
            Transaction.category_id.is_not(None),
            Transaction.needs_review.is_(False),
            Transaction.merchant_raw.is_not(None),
            Transaction.kind.in_([TransactionKind.expense, TransactionKind.income]),
        )
        .order_by(Transaction.date, Transaction.id)
    ).all()

    counts: dict[str, Counter[int]] = defaultdict(Counter)
    clean: dict[tuple[str, int], str] = {}
    for raw, merchant_clean, category_id in rows:
        key = merchant_key(raw)
        if not key:
            continue
        counts[key][category_id] += 1
        if merchant_clean:
            clean[(key, category_id)] = merchant_clean  # latest wins

    learned: dict[str, Learned] = {}
    for key, by_category in counts.items():
        category_id, n = by_category.most_common(1)[0]
        if n / by_category.total() >= _MIN_SHARE:
            learned[key] = Learned(category_id, clean.get((key, category_id)))
    return learned
