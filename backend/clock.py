""""Today" on the signed-in person's own calendar.

The server runs in UTC, which is already tomorrow on a Brazilian evening
(after 21h). ``require_auth`` puts the person's IANA time zone (sent by the
browser, kept on the user) in the request session's ``info``; ``today(db)``
reads it. Without one (cron jobs, tests, an old client) it is the server's
own date, as before.
"""

import datetime as dt
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy.orm import Session

TZ_KEY = "timezone"


def valid_timezone(name: str | None) -> str | None:
    """The name if it is a known IANA zone, else None."""
    if not name or len(name) > 64:
        return None
    try:
        ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError):
        return None
    return name


def today(db: Session | None = None) -> dt.date:
    name = db.info.get(TZ_KEY) if db is not None else None
    if name:
        return dt.datetime.now(ZoneInfo(name)).date()
    return dt.date.today()
