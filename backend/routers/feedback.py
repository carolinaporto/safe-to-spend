"""The Feedback button: anyone signed in sends a message, the admins read
them in the admin screen and tick them off once handled."""

import datetime as dt

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.deps import deny_in_demo, require_admin, require_auth
from backend.models.feedback import Feedback
from backend.models.user import User

router = APIRouter(tags=["feedback"])

# A person can't flood the admins' list: at most this many a day.
DAILY_LIMIT = 30


class FeedbackIn(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    page: str = Field(default="", max_length=300)


class FeedbackOut(BaseModel):
    id: int
    message: str
    page: str
    created_at: dt.datetime
    done_at: dt.datetime | None
    user_name: str | None
    user_email: str | None


class FeedbackDone(BaseModel):
    done: bool


@router.post(
    "/api/feedback",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(deny_in_demo)],
)
def send_feedback(
    body: FeedbackIn,
    user: User = Depends(require_auth),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    message = body.message.strip()
    if not message:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Empty message.")
    since = dt.datetime.now(dt.UTC) - dt.timedelta(days=1)
    recent = db.scalar(
        select(func.count())
        .select_from(Feedback)
        .where(Feedback.user_id == user.id, Feedback.created_at >= since)
    )
    if (recent or 0) >= DAILY_LIMIT:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Too many messages today. Try again tomorrow.",
        )
    row = Feedback(user_id=user.id, message=message, page=body.page.strip())
    db.add(row)
    db.commit()
    return {"id": row.id}


admin = APIRouter(
    prefix="/api/admin", tags=["admin"], dependencies=[Depends(require_admin)]
)


@admin.get("/feedback", response_model=list[FeedbackOut])
def list_feedback(db: Session = Depends(get_db)) -> list[FeedbackOut]:
    rows = db.execute(
        select(Feedback, User.name, User.email)
        .outerjoin(User, User.id == Feedback.user_id)
        .order_by(Feedback.done_at.is_not(None), Feedback.created_at.desc())
    ).all()
    return [
        FeedbackOut(
            id=f.id,
            message=f.message,
            page=f.page,
            created_at=f.created_at,
            done_at=f.done_at,
            user_name=name,
            user_email=email,
        )
        for f, name, email in rows
    ]


@admin.post("/feedback/{feedback_id}/done", status_code=status.HTTP_204_NO_CONTENT)
def mark_feedback(
    feedback_id: int, body: FeedbackDone, db: Session = Depends(get_db)
) -> None:
    row = db.get(Feedback, feedback_id)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found.")
    row.done_at = dt.datetime.now(dt.UTC) if body.done else None
    db.commit()
