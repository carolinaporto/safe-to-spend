from enum import StrEnum

from sqlalchemy import Enum as SAEnum


def pg_enum(enum_cls: type[StrEnum]) -> SAEnum:
    """A VARCHAR-backed enum column that stores the enum *value*.

    ``native_enum=False`` keeps migrations simple (no ALTER TYPE); the
    ``values_callable`` makes SQLAlchemy persist ``member.value`` rather than
    ``member.name`` (which matters for e.g. ``in`` vs the ``in_`` member name).
    """
    return SAEnum(
        enum_cls,
        native_enum=False,
        length=20,
        values_callable=lambda cls: [m.value for m in cls],
    )


class AccountKind(StrEnum):
    checking = "checking"
    savings = "savings"
    credit_card = "credit_card"
    cash = "cash"
    external = "external"
    # Where savings go (monthly mode): counted in net worth, and its balance
    # is the "total saved" figure.
    investment = "investment"


class Currency(StrEnum):
    USD = "USD"
    BRL = "BRL"


class CategoryNature(StrEnum):
    essential = "essential"
    discretionary = "discretionary"
    setup = "setup"
    fee = "fee"
    income = "income"
    # Monthly mode: bills already taken off the top of the month (rent,
    # utilities, subscriptions), so they never eat into what's left to spend.
    fixed = "fixed"


class TransactionDirection(StrEnum):
    in_ = "in"
    out = "out"


class TransactionKind(StrEnum):
    expense = "expense"
    income = "income"
    transfer = "transfer"
    adjustment = "adjustment"


class TransactionSource(StrEnum):
    manual = "manual"
    csv = "csv"
    api = "api"


class PersonRole(StrEnum):
    me = "me"
    roommate = "roommate"
    parent = "parent"
    other = "other"


class MerchantMatchType(StrEnum):
    contains = "contains"
    regex = "regex"


class RecurringFrequency(StrEnum):
    weekly = "weekly"
    monthly = "monthly"
    yearly = "yearly"


class ExternalTreatment(StrEnum):
    gift = "gift"
    owe = "owe"


class BudgetMode(StrEnum):
    """How the user thinks about her money (docs/MULTIUSER.md, M3)."""

    # "I have X to spend until date Y."
    pot = "pot"
    # "I receive Z a month; after fixed costs and savings, G is left."
    monthly = "monthly"


class PotSource(StrEnum):
    """Where a pot's money comes from."""

    # The pot is what's in my own accounts (net of what people owe me and
    # what I owe them). Money landing in an account joins it automatically.
    balances = "balances"
    # The pot is an amount I state, plus what I explicitly add to it, minus
    # what I spend from its start date.
    amount = "amount"


class LeftoverRule(StrEnum):
    """Monthly mode: what happens to what's left at the end of a month."""

    # Carried into next month's spendable amount (a deficit is carried too).
    rollover = "rollover"
    # Moved to savings; next month starts from zero.
    sweep = "sweep"
