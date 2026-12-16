from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from backend.database import Base
from backend.models.enums import CategoryNature, pg_enum
from backend.tenancy import UserOwned


class Category(UserOwned, Base):
    __tablename__ = "categories"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    parent_id: Mapped[int | None] = mapped_column(
        ForeignKey("categories.id", ondelete="SET NULL")
    )
    nature: Mapped[CategoryNature] = mapped_column(pg_enum(CategoryNature))
    icon: Mapped[str] = mapped_column(String(40), default="")
    color: Mapped[str] = mapped_column(String(16), default="")
    is_archived: Mapped[bool] = mapped_column(default=False)
