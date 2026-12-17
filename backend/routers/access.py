"""Account access (docs/MULTIUSER.md, phase M2).

Public (no token): look up and use an invite link or a password-reset link.
Those are throttled per IP on failed lookups (``login_throttle``) on top of
the coarse API rate limit.

Signed in: change your password, sign out of every device.
"""

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.deps import deny_in_demo, require_auth
from backend.models.user import User
from backend.schemas.access import (
    AcceptInviteRequest,
    ChangePasswordRequest,
    CompleteResetRequest,
    InviteInfo,
    LinkRequest,
    ResetDataOut,
    ResetDataRequest,
    ResetInfo,
    TokenResponse,
)
from backend.security import create_access_token, verify_password
from backend.services import account_links as links
from backend.services.login_throttle import (
    client_ip,
    enforce_not_locked_out,
    enforce_token_not_locked_out,
    record_attempt,
    record_token_failure,
)
from backend.services.reset import reset_user_data

router = APIRouter(prefix="/api/auth", tags=["account"])

_LINK_ERRORS = {
    "unknown": (status.HTTP_404_NOT_FOUND, "This link is not valid."),
    "used": (status.HTTP_410_GONE, "This link has already been used."),
    "expired": (status.HTTP_410_GONE, "This link has expired."),
    "revoked": (status.HTTP_410_GONE, "This link has been revoked."),
}
_FORM_ERRORS = {
    "email_mismatch": (
        status.HTTP_400_BAD_REQUEST,
        "This invite is for a different email address.",
    ),
    "email_taken": (
        status.HTTP_409_CONFLICT,
        "An account with this email already exists.",
    ),
}


def _refuse(db: Session, ip: str, err: links.LinkError) -> HTTPException:
    """Roll back whatever the attempt started; a bad token counts against
    the caller's IP, a bad form doesn't."""
    db.rollback()
    if err.reason in _LINK_ERRORS:
        record_token_failure(db, ip)
        code, detail = _LINK_ERRORS[err.reason]
    else:
        code, detail = _FORM_ERRORS[err.reason]
    return HTTPException(status_code=code, detail=detail)


def _token_for(user: User) -> TokenResponse:
    return TokenResponse(access_token=create_access_token(user.id, user.token_version))


# ------------------------------------------------------------------ invites


@router.post("/invite/check", response_model=InviteInfo)
def check_invite(
    body: LinkRequest, request: Request, db: Session = Depends(get_db)
) -> InviteInfo:
    ip = client_ip(request)
    enforce_token_not_locked_out(db, ip)
    try:
        invite = links.find_invite(db, body.token)
    except links.LinkError as err:
        raise _refuse(db, ip, err) from None
    return InviteInfo(
        email=invite.email, name=invite.name, expires_at=invite.expires_at
    )


@router.post(
    "/invite/accept",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(deny_in_demo)],
)
def accept_invite(
    body: AcceptInviteRequest, request: Request, db: Session = Depends(get_db)
) -> TokenResponse:
    """Create the account and sign it in."""
    ip = client_ip(request)
    enforce_token_not_locked_out(db, ip)
    try:
        user = links.accept_invite(
            db,
            token=body.token,
            name=body.name,
            email=body.email,
            password=body.password,
        )
    except links.LinkError as err:
        raise _refuse(db, ip, err) from None
    db.commit()
    return _token_for(user)


# ------------------------------------------------------------ password reset


@router.post("/reset/check", response_model=ResetInfo)
def check_reset(
    body: LinkRequest, request: Request, db: Session = Depends(get_db)
) -> ResetInfo:
    ip = client_ip(request)
    enforce_token_not_locked_out(db, ip)
    try:
        reset, user = links.find_password_reset(db, body.token)
    except links.LinkError as err:
        raise _refuse(db, ip, err) from None
    return ResetInfo(email=user.email, expires_at=reset.expires_at)


@router.post(
    "/reset/complete",
    response_model=TokenResponse,
    dependencies=[Depends(deny_in_demo)],
)
def complete_reset(
    body: CompleteResetRequest, request: Request, db: Session = Depends(get_db)
) -> TokenResponse:
    """Set the new password, sign out every other session, sign this one in."""
    ip = client_ip(request)
    enforce_token_not_locked_out(db, ip)
    try:
        user = links.complete_password_reset(
            db, token=body.token, password=body.password
        )
    except links.LinkError as err:
        raise _refuse(db, ip, err) from None
    db.commit()
    return _token_for(user)


# ------------------------------------------------------------------ account


@router.post(
    "/password",
    response_model=TokenResponse,
    dependencies=[Depends(deny_in_demo)],
)
def change_password(
    body: ChangePasswordRequest,
    request: Request,
    user: User = Depends(require_auth),
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Needs the current password (throttled like a login, so a stolen token
    can't be used to guess it). Signs out every other session and returns a
    fresh token for this one."""
    ip = client_ip(request)
    enforce_not_locked_out(db, ip, user.email)
    if not verify_password(body.current_password, user.password_hash):
        record_attempt(db, ip, succeeded=False, email=user.email)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    links.set_password(user, body.new_password)
    db.commit()
    return _token_for(user)


@router.post(
    "/reset-data",
    response_model=ResetDataOut,
    dependencies=[Depends(deny_in_demo)],
)
def reset_data(
    body: ResetDataRequest,
    request: Request,
    user: User = Depends(require_auth),
    db: Session = Depends(get_db),
) -> ResetDataOut:
    """Delete all of this user's data (accounts, transactions, plan, ...) and
    keep the login, so they can start over from the first-run wizard. Needs
    the current password, throttled like a login."""
    ip = client_ip(request)
    enforce_not_locked_out(db, ip, user.email)
    if not verify_password(body.current_password, user.password_hash):
        record_attempt(db, ip, succeeded=False, email=user.email)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    deleted = reset_user_data(db, user.id, keep_categories=body.keep_categories)
    db.commit()
    return ResetDataOut(deleted=deleted)


@router.post(
    "/logout-all",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(deny_in_demo)],
)
def logout_everywhere(
    user: User = Depends(require_auth), db: Session = Depends(get_db)
) -> None:
    """Invalidate every token of this user, including the one in use."""
    links.bump_token_version(user)
    db.commit()
