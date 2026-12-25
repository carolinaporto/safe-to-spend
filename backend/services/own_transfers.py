"""Money moved between the user's own accounts (Wise -> Chase, Chase -> Wise).

Such a move shows up in both statements: money leaving one account, money
arriving in the other. Neither side is spending or income. An imported row is
taken for one when

* the bank says so (the Wise API marks a send to the user's own name and a
  top-up of the balance: ``ParsedRow.own_transfer``);
* it names one of the user's other accounts ("WISE US INC" on the Chase
  statement when there is a Wise account);
* it carries the user's own full name (a Zelle or a transfer to herself).

The rows become transfer legs, and the two legs are paired into one transfer
when both exist (``card_payments.pair_transfer_legs``). Wise takes its fee on
top of what arrives, so the pair allows the arriving side to be a little
smaller; the difference is the transfer's cost.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.models.account import Account
from backend.models.enums import AccountKind
from backend.models.user import User
from backend.services.merchant_memory import merchant_key
from backend.tenancy import current_user_id

PROVIDER = "Own transfer"

# Words in account names that say nothing about where the money is.
_GENERIC = {
    "account",
    "bank",
    "banco",
    "brl",
    "card",
    "cartao",
    "cash",
    "checking",
    "conta",
    "corrente",
    "credit",
    "credito",
    "debit",
    "debito",
    "dinheiro",
    "eur",
    "gbp",
    "inc",
    "jar",
    "main",
    "minha",
    "my",
    "personal",
    "poupanca",
    "reserva",
    "savings",
    "usd",
    "wallet",
    "carteira",
}
# Not a move between accounts even if the account's name shows up.
_NOT_A_TRANSFER = {"refund", "estorno", "cashback", "fee", "tarifa", "interest"}
# Accounts whose statements are read for this. A card's bill is
# ``card_payments``' business; an external account isn't the user's.
_SOURCES = {
    AccountKind.checking,
    AccountKind.savings,
    AccountKind.cash,
    AccountKind.investment,
}


def _words(text: str | None) -> set[str]:
    return {w for w in merchant_key(text).split() if len(w) >= 3}


def name_words(full_name: str | None) -> tuple[str, str] | None:
    """First and last word of a person's name, or None for a single word."""
    words = merchant_key(full_name).split()
    if len(words) < 2:
        return None
    return words[0], words[-1]


def has_name(text: str | None, name: tuple[str, str] | None) -> bool:
    """Both the first and the last name are in the text (a relative with the
    same surname is not the user)."""
    if name is None:
        return False
    words = set(merchant_key(text).split())
    return name[0] in words and name[1] in words


class Matcher:
    """What the user's other accounts and own name look like in a statement
    of ``account``."""

    def __init__(self, db: Session, account: Account) -> None:
        self.enabled = account.kind in _SOURCES
        mine = _words(account.name) | _words(account.institution)
        others: set[str] = set()
        for other in db.execute(
            select(Account).where(
                Account.id != account.id,
                Account.kind.in_(list(_SOURCES)),
            )
        ).scalars():
            others |= _words(other.name) | _words(other.institution)
        self.account_words = others - mine - _GENERIC
        user_id = current_user_id(db)
        user = db.get(User, user_id) if user_id is not None else None
        self.name = name_words(user.name if user else None)

    def matches(self, merchant_raw: str | None, hinted: bool = False) -> bool:
        if not self.enabled:
            return False
        if hinted:
            return True
        words = set(merchant_key(merchant_raw).split())
        if not words or words & _NOT_A_TRANSFER:
            return False
        if words & self.account_words:
            return True
        return has_name(merchant_raw, self.name)
