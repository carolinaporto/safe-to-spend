"""Start over: delete every row one user owns, keep the login.

Children go before parents (reverse of the schema's dependency order), each
delete filtered by the user explicitly on top of the session's tenancy
scope, so another user's rows can't be reached even by mistake.
"""

from sqlalchemy import delete
from sqlalchemy.orm import Session

from backend.database import Base
from backend.tenancy import _owned_classes

# Kept when the user asks to keep their categories: what teaches the import.
KEEPABLE = ("categories", "merchant_rules")


def reset_user_data(
    db: Session, user_id: int, *, keep_categories: bool
) -> dict[str, int]:
    owned = {cls.__table__.name: cls for cls in _owned_classes()}
    keep = set(KEEPABLE) if keep_categories else set()
    deleted: dict[str, int] = {}
    for table in reversed(Base.metadata.sorted_tables):
        cls = owned.get(table.name)
        if cls is None or table.name in keep:
            continue
        result = db.execute(delete(cls).where(cls.user_id == user_id))
        if result.rowcount:
            deleted[table.name] = result.rowcount
    return deleted
