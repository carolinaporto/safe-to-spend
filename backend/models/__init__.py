# All models are imported here so Alembic autogenerate sees their metadata.

from backend.database import Base
from backend.models.account import Account
from backend.models.account_token import Invite, PasswordReset
from backend.models.bank_connection import BankConnection
from backend.models.budget import Budget
from backend.models.budget_month import BudgetMonth
from backend.models.category import Category
from backend.models.expense_share import ExpenseShare
from backend.models.feedback import Feedback
from backend.models.fx_rate import FxRate
from backend.models.import_batch import ImportBatch
from backend.models.login_attempt import LoginAttempt
from backend.models.merchant_rule import MerchantRule
from backend.models.person import Person
from backend.models.plan_config import PlanConfig
from backend.models.recurring_rule import RecurringRule
from backend.models.transaction import Transaction
from backend.models.transfer import Transfer
from backend.models.user import User

# The user's data, in FK-safe order for delete/wipe. Auth tables (login
# attempts) are deliberately excluded. Used by backend.reset and the backup job.
LEDGER_MODELS: tuple[type[Base], ...] = (
    Budget,
    BudgetMonth,
    PlanConfig,
    MerchantRule,
    Transfer,
    ExpenseShare,
    Transaction,
    RecurringRule,
    ImportBatch,
    FxRate,
    Account,
    Category,
    Person,
)

__all__ = [
    "Base",
    "Account",
    "BankConnection",
    "Budget",
    "BudgetMonth",
    "Category",
    "ExpenseShare",
    "Feedback",
    "FxRate",
    "ImportBatch",
    "Invite",
    "LoginAttempt",
    "MerchantRule",
    "PasswordReset",
    "PlanConfig",
    "Person",
    "RecurringRule",
    "Transaction",
    "Transfer",
    "User",
    "LEDGER_MODELS",
]
