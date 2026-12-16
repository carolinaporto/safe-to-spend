"""Admin screen (docs/MULTIUSER.md, phase M2): users, invites, password-reset
links. Every route answers 404 to anyone but an admin (``require_admin``), so
the screen's existence isn't advertised.

Links are returned with their token exactly once, at creation: only the
token's hash is stored, so a lost link can't be shown again — revoke it and
create another.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, aliased

from backend.config import get_settings
from backend.database import get_db
from backend.deps import deny_in_demo, require_admin
from backend.models.account_token import Invite, PasswordReset
from backend.models.user import User
from backend.schemas.access import (
    AdminUserOut,
    InviteCreate,
    InviteCreated,
    InviteOut,
    PasswordResetCreated,
    PasswordResetOut,
)
from backend.services import account_links as links

router = APIRouter(
    prefix="/api/admin", tags=["admin"], dependencies=[Depends(require_admin)]
)

_STATE_CONFLICT = {
    "used": "Already used.",
    "expired": "Already expired.",
    "revoked": "Already revoked.",
}


def _not_found() -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, "Not found")


def _invite_out(invite: Invite, used_by_email: str | None) -> InviteOut:
    return InviteOut(
        id=invite.id,
        email=invite.email,
        name=invite.name,
        status=links.link_status(invite),
        created_at=invite.created_at,
        expires_at=invite.expires_at,
        used_at=invite.used_at,
        used_by_email=used_by_email,
    )


def _reset_out(reset: PasswordReset, user_email: str) -> PasswordResetOut:
    return PasswordResetOut(
        id=reset.id,
        user_id=reset.user_id,
        user_email=user_email,
        status=links.link_status(reset),
        created_at=reset.created_at,
        expires_at=reset.expires_at,
        used_at=reset.used_at,
    )


# -------------------------------------------------------------------- users


@router.get("/users", response_model=list[AdminUserOut])
def list_users(db: Session = Depends(get_db)) -> list[User]:
    return list(db.scalars(select(User).order_by(User.created_at, User.id)))


# ------------------------------------------------------------------ invites


@router.get("/invites", response_model=list[InviteOut])
def list_invites(db: Session = Depends(get_db)) -> list[InviteOut]:
    used_by = aliased(User)
    rows = db.execute(
        select(Invite, used_by.email)
        .outerjoin(used_by, used_by.id == Invite.used_by_id)
        .order_by(Invite.created_at.desc(), Invite.id.desc())
    ).all()
    return [_invite_out(invite, email) for invite, email in rows]


@router.post(
    "/invites",
    response_model=InviteCreated,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(deny_in_demo)],
)
def create_invite(
    body: InviteCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> InviteCreated:
    settings = get_settings()
    days = body.expires_in_days or settings.invite_default_days
    if days > settings.invite_max_days:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"An invite can last at most {settings.invite_max_days} days.",
        )
    try:
        invite, token = links.create_invite(
            db, created_by=admin, email=body.email, name=body.name, days=days
        )
    except links.LinkError:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "A user with this email already exists."
        ) from None
    db.commit()
    db.refresh(invite)
    return InviteCreated(
        invite=_invite_out(invite, None), token=token, path=f"/invite/{token}"
    )


@router.post(
    "/invites/{invite_id}/revoke",
    response_model=InviteOut,
    dependencies=[Depends(deny_in_demo)],
)
def revoke_invite(invite_id: int, db: Session = Depends(get_db)) -> InviteOut:
    invite = db.get(Invite, invite_id)
    if invite is None:
        raise _not_found()
    try:
        links.revoke_invite(db, invite)
    except links.LinkError as err:
        raise HTTPException(
            status.HTTP_409_CONFLICT, _STATE_CONFLICT[err.reason]
        ) from None
    db.commit()
    return _invite_out(invite, None)


# ------------------------------------------------------------ password resets


@router.get("/password-resets", response_model=list[PasswordResetOut])
def list_password_resets(db: Session = Depends(get_db)) -> list[PasswordResetOut]:
    rows = db.execute(
        select(PasswordReset, User.email)
        .join(User, User.id == PasswordReset.user_id)
        .order_by(PasswordReset.created_at.desc(), PasswordReset.id.desc())
    ).all()
    return [_reset_out(reset, email) for reset, email in rows]


@router.post(
    "/users/{user_id}/password-reset",
    response_model=PasswordResetCreated,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(deny_in_demo)],
)
def create_password_reset(
    user_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PasswordResetCreated:
    user = db.get(User, user_id)
    if user is None:
        raise _not_found()
    reset, token = links.create_password_reset(db, created_by=admin, user=user)
    db.commit()
    db.refresh(reset)
    return PasswordResetCreated(
        reset=_reset_out(reset, user.email), token=token, path=f"/reset/{token}"
    )


@router.post(
    "/password-resets/{reset_id}/revoke",
    response_model=PasswordResetOut,
    dependencies=[Depends(deny_in_demo)],
)
def revoke_password_reset(
    reset_id: int, db: Session = Depends(get_db)
) -> PasswordResetOut:
    reset = db.get(PasswordReset, reset_id)
    if reset is None:
        raise _not_found()
    try:
        links.revoke_password_reset(db, reset)
    except links.LinkError as err:
        raise HTTPException(
            status.HTTP_409_CONFLICT, _STATE_CONFLICT[err.reason]
        ) from None
    db.commit()
    user = db.get(User, reset.user_id)
    return _reset_out(reset, user.email if user else "")
