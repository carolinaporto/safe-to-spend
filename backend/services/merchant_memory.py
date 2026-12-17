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


# ------------------------------------------------------------ bank categories

# What the bank calls a purchase -> names the user's own categories tend to
# have (the English and pt-BR starter sets, and common variants), best first.
# Keys and names are compared through ``merchant_key`` (lower, no accents,
# no punctuation).
_BANK_SYNONYMS: dict[str, list[str]] = {
    # Chase card export
    "groceries": ["groceries", "grocery", "mercado", "supermercado"],
    "food drink": ["eating out", "restaurants", "restaurantes", "food",
                   "dining", "alimentacao"],
    "gas": ["gas", "fuel", "transport", "transporte", "combustivel"],
    "automotive": ["car", "carro", "transport", "transporte"],
    "travel": ["travel", "viagens", "viagem"],
    "shopping": ["shopping", "compras"],
    "entertainment": ["fun", "entertainment", "lazer"],
    "health wellness": ["health", "saude"],
    "bills utilities": ["utilities", "contas da casa", "bills", "contas"],
    "fees adjustments": ["bank fees", "fees", "tarifas bancarias", "tarifas"],
    "gifts donations": ["gifts", "presentes", "donations", "doacoes"],
    "home": ["home", "casa"],
    "personal": ["personal", "pessoal"],
    "education": ["education", "educacao"],
    # Brazilian exports with a category column
    "supermercado": ["mercado", "supermercado", "groceries"],
    "mercado": ["mercado", "supermercado", "groceries"],
    "alimentacao": ["restaurantes", "alimentacao", "eating out", "restaurants"],
    "restaurante": ["restaurantes", "eating out", "restaurants"],
    "restaurantes": ["restaurantes", "eating out", "restaurants"],
    "transporte": ["transporte", "transport"],
    "saude": ["saude", "health"],
    "lazer": ["lazer", "fun", "entertainment"],
    "viagem": ["viagens", "viagem", "travel"],
    "educacao": ["educacao", "education"],
    "vestuario": ["compras", "roupas", "shopping", "clothes"],
    "casa": ["casa", "contas da casa", "home"],
    "servicos": ["assinaturas", "subscriptions"],
    "assinaturas": ["assinaturas", "subscriptions"],
}


def bank_category_guesser(
    categories: dict[int, str],
    known_pairs: list[tuple[str, str, int]],
):
    """Build ``guess(bank_category) -> category_id | None``.

    ``known_pairs`` are (bank label, merchant key, user category) from rows of
    the same file whose category is already known (rule or history): the
    user's own habit for a bank label wins over the name synonyms. A habit is
    counted in distinct merchants, so one café visited daily doesn't decide
    what every "Food & Drink" place is.
    """
    by_name: dict[str, int] = {}
    for cid, name in categories.items():
        by_name.setdefault(merchant_key(name), cid)

    seen: dict[str, Counter[int]] = defaultdict(Counter)
    for label, merchant, cid in set(known_pairs):
        key = merchant_key(label)
        if key and merchant:
            seen[key][cid] += 1

    def guess(label: str) -> int | None:
        key = merchant_key(label)
        if not key:
            return None
        habit = seen.get(key)
        if habit:
            cid, n = habit.most_common(1)[0]
            if n >= 2 and n / habit.total() >= _MIN_SHARE:
                return cid
        for name in [key, *_BANK_SYNONYMS.get(key, [])]:
            if name in by_name:
                return by_name[name]
        return None

    return guess
