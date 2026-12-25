import datetime as dt

from pydantic import Field

from backend.schemas.common import ApiModel
from backend.schemas.imports import PreviewOut


class ConnectionOut(ApiModel):
    provider: str
    token_hint: str
    created_at: dt.datetime
    last_synced_at: dt.datetime | None
    # Accounts the daily fetch covers: those fetched from Wise at least once.
    auto_accounts: list[str] = Field(default_factory=list)


class ConnectionsOut(ApiModel):
    # False when the server has no BANK_TOKEN_KEY: the screen hides the feature.
    available: bool
    connections: list[ConnectionOut]


class WiseTokenIn(ApiModel):
    token: str = Field(min_length=8, max_length=200)


class WisePreviewIn(ApiModel):
    account_id: int
    # First day to bring, on the user's calendar. None: the day after the
    # account's last imported transaction (or 90 days back).
    since: dt.date | None = None


class WisePreviewOut(PreviewOut):
    since: dt.date
    # The end of the window read. The commit reads exactly this window again,
    # so nothing new slips in unseen between preview and save.
    until: dt.datetime
    skipped: dict[str, int]


class WiseCommitIn(ApiModel):
    account_id: int
    since: dt.date
    until: dt.datetime
    overrides: dict[str, int | None] = Field(default_factory=dict)
    skip: list[str] = Field(default_factory=list)
