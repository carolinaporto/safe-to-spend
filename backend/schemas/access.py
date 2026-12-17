"""Request / response models for account access (phase M2): sign-up by
invite, password reset and change, and the admin screen."""

import datetime as dt
import re
from typing import Annotated

from pydantic import AfterValidator, BaseModel, Field

from backend.config import get_settings
from backend.schemas.common import ApiModel
from backend.services.account_links import LinkStatus

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
# bcrypt only looks at the first 72 bytes; refuse longer passwords rather
# than silently ignoring their tail.
_BCRYPT_MAX_BYTES = 72


def _check_password(value: str) -> str:
    minimum = get_settings().password_min_length
    if len(value) < minimum:
        raise ValueError(f"Password must be at least {minimum} characters")
    if len(value.encode("utf-8")) > _BCRYPT_MAX_BYTES:
        raise ValueError("Password must be at most 72 bytes")
    if not value.strip():
        raise ValueError("Password can't be only spaces")
    return value


def _check_email(value: str) -> str:
    value = value.strip().lower()
    if not _EMAIL_RE.match(value):
        raise ValueError("Enter a valid email address")
    return value


def _check_name(value: str) -> str:
    value = value.strip()
    if not value:
        raise ValueError("Name is required")
    return value


NewPassword = Annotated[str, Field(max_length=256), AfterValidator(_check_password)]
Email = Annotated[str, Field(max_length=254), AfterValidator(_check_email)]
Name = Annotated[str, Field(max_length=120), AfterValidator(_check_name)]
Token = Annotated[str, Field(min_length=1, max_length=128)]


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


# ------------------------------------------------------------------ public


class LinkRequest(BaseModel):
    token: Token


class InviteInfo(BaseModel):
    email: str | None
    name: str
    expires_at: dt.datetime


class AcceptInviteRequest(BaseModel):
    token: Token
    name: Name
    email: Email
    password: NewPassword


class ResetInfo(BaseModel):
    email: str
    expires_at: dt.datetime


class CompleteResetRequest(BaseModel):
    token: Token
    password: NewPassword


# ------------------------------------------------------------------ account


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(max_length=256)
    new_password: NewPassword


class ResetDataRequest(BaseModel):
    current_password: str = Field(max_length=256)
    keep_categories: bool = True


class ResetDataOut(BaseModel):
    deleted: dict[str, int]


# ------------------------------------------------------------------- admin


class AdminUserOut(ApiModel):
    id: int
    name: str
    email: str
    is_admin: bool
    created_at: dt.datetime


class InviteCreate(BaseModel):
    email: Email | None = None
    name: Annotated[str, Field(max_length=120)] = ""
    expires_in_days: int | None = Field(default=None, ge=1)


class InviteOut(BaseModel):
    id: int
    email: str | None
    name: str
    status: LinkStatus
    created_at: dt.datetime
    expires_at: dt.datetime
    used_at: dt.datetime | None
    used_by_email: str | None


class InviteCreated(BaseModel):
    invite: InviteOut
    # Shown once: only its hash is stored.
    token: str
    path: str


class PasswordResetOut(BaseModel):
    id: int
    user_id: int
    user_email: str
    status: LinkStatus
    created_at: dt.datetime
    expires_at: dt.datetime
    used_at: dt.datetime | None


class PasswordResetCreated(BaseModel):
    reset: PasswordResetOut
    token: str
    path: str
