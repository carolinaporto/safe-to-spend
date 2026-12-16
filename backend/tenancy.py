"""Per-user data isolation (docs/MULTIUSER.md, phase M1).

Every ledger table carries ``user_id``. Instead of hand-filtering each of the
app's queries, isolation is enforced once, at the session level:

* **Reads** — every ORM SELECT / UPDATE / DELETE that touches an owned model
  gets ``user_id = <current user>`` added through ``with_loader_criteria``.
  ``Session.get`` goes through the same hook, so fetching another user's row
  by id finds nothing and the routers answer 404.
* **Writes** — before every flush, new owned rows are stamped with the
  current user, a row of another user can't be inserted or modified, and
  every foreign key pointing at an owned table (account_id, category_id,
  person_id, ...) must reference a row of the same user.

The scope lives in ``session.info``:

* ``user_id`` — set by ``require_auth`` for the request's session.
* ``system`` — set by trusted jobs (cron, seed, reset, migrations helpers)
  that legitimately span users. Reads are unfiltered and new rows must
  carry an explicit ``user_id``.

A session with neither **fails closed**: owned rows are invisible and any
write to them raises.
"""

from __future__ import annotations

from collections import defaultdict

from sqlalchemy import ForeignKey, Integer, event, false, select
from sqlalchemy.orm import (
    Mapped,
    ORMExecuteState,
    Session,
    declared_attr,
    mapped_column,
    with_loader_criteria,
)

USER_ID = "user_id"
SYSTEM = "system"


class TenancyError(RuntimeError):
    """A write that would cross users, or an unscoped write."""


class UserOwned:
    """Mixin for every table whose rows belong to one user."""

    @declared_attr
    def user_id(cls) -> Mapped[int]:  # noqa: N805
        return mapped_column(
            Integer,
            ForeignKey("users.id", ondelete="CASCADE"),
            index=True,
        )


def scope_to_user(session: Session, user_id: int) -> None:
    session.info.pop(SYSTEM, None)
    session.info[USER_ID] = user_id


def scope_as_system(session: Session) -> None:
    session.info.pop(USER_ID, None)
    session.info[SYSTEM] = True


def current_user_id(session: Session) -> int | None:
    return session.info.get(USER_ID)


def _owned_classes() -> list[type]:
    # Imported lazily: models import this module for the mixin.
    from backend.database import Base

    return [
        m.class_
        for m in Base.registry.mappers
        if issubclass(m.class_, UserOwned)
    ]


@event.listens_for(Session, "do_orm_execute")
def _scope_queries(state: ORMExecuteState) -> None:
    if not (state.is_select or state.is_update or state.is_delete):
        return
    info = state.session.info
    if info.get(SYSTEM) or state.execution_options.get("tenancy_bypass"):
        return
    user_id = info.get(USER_ID)
    for cls in _owned_classes():
        # A plain expression, not a lambda: the user id must be a bound
        # parameter of every execution. A lambda with untracked closure
        # variables gets cached with the first user's id baked in.
        condition = false() if user_id is None else cls.user_id == user_id
        criterion = with_loader_criteria(cls, condition, include_aliases=True)
        state.statement = state.statement.options(criterion)


def _owned_fk_targets(obj: UserOwned) -> list[tuple[type, str]]:
    """(target class, local attribute) for each FK of ``obj`` that points at
    an owned table."""
    owned_by_table = {cls.__table__.name: cls for cls in _owned_classes()}
    targets: list[tuple[type, str]] = []
    for column in obj.__table__.columns:
        for fk in column.foreign_keys:
            target = owned_by_table.get(fk.column.table.name)
            if target is not None:
                targets.append((target, column.key))
    return targets


@event.listens_for(Session, "before_flush")
def _guard_writes(session: Session, _ctx, _instances) -> None:
    info = session.info
    system = bool(info.get(SYSTEM))
    user_id = info.get(USER_ID)

    touched = [
        o for o in (*session.new, *session.dirty) if isinstance(o, UserOwned)
    ]
    if not touched:
        return
    if not system and user_id is None:
        raise TenancyError("write to user data from an unscoped session")

    # 1. Ownership of the rows themselves.
    for obj in touched:
        if obj in session.new and obj.user_id is None:
            if system:
                raise TenancyError(
                    f"system session must set user_id on new "
                    f"{type(obj).__name__}"
                )
            obj.user_id = user_id
        elif not system and obj.user_id != user_id:
            raise TenancyError(
                f"{type(obj).__name__} belongs to another user"
            )

    # 2. Every reference to another owned row stays within the same user.
    wanted: dict[tuple[type, int], set[int]] = defaultdict(set)
    for obj in touched:
        for target, attr in _owned_fk_targets(obj):
            ref = getattr(obj, attr)
            if ref is not None:
                wanted[(target, obj.user_id)].add(ref)
    if not wanted:
        return
    with session.no_autoflush:
        pending = {
            (type(o), o.user_id, o.id)
            for o in session.new
            if isinstance(o, UserOwned)
        }
        for (target, owner), ids in wanted.items():
            ids = {i for i in ids if (target, owner, i) not in pending}
            if not ids:
                continue
            # Explicitly filtered by the row's owner, so it is safe to skip
            # the session scope (a system session has none).
            found = set(
                session.execute(
                    select(target.id).where(
                        target.id.in_(ids), target.user_id == owner
                    ),
                    execution_options={"tenancy_bypass": True},
                ).scalars()
            )
            missing = ids - found
            if missing:
                raise TenancyError(
                    f"reference to {target.__name__} {sorted(missing)} "
                    "outside the row's user"
                )
