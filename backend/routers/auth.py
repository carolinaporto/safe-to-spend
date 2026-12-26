from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.deps import deny_in_demo, require_auth
from backend.models.user import User
from backend.security import create_access_token, hash_password, verify_password
from backend.services.login_throttle import (
    client_ip,
    enforce_not_locked_out,
    record_attempt,
)
from backend.services.users import get_by_email, normalize_email

router = APIRouter(prefix="/api/auth", tags=["auth"])

# Compared against when the email is unknown, so a miss costs the same bcrypt
# time as a wrong password and response timing doesn't reveal who has an
# account.
_DUMMY_HASH = hash_password("timing-equaliser-not-a-real-password")


class LoginRequest(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=256)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class MeOut(BaseModel):
    id: int
    email: str
    name: str
    is_admin: bool


@router.post("/login", response_model=TokenResponse)
def login(
    body: LoginRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> TokenResponse:
    ip = client_ip(request)
    email = normalize_email(body.email)
    enforce_not_locked_out(db, ip, email)

    user = get_by_email(db, email)
    ok = verify_password(
        body.password, user.password_hash if user else _DUMMY_HASH
    )
    if user is None or not ok:
        record_attempt(db, ip, succeeded=False, email=email)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
        )

    record_attempt(db, ip, succeeded=True, email=email)
    return TokenResponse(
        access_token=create_access_token(user.id, user.token_version)
    )


@router.get("/me", response_model=MeOut)
def me(user: User = Depends(require_auth)) -> User:
    return user


class MeUpdate(BaseModel):
    # The full name as banks print it: it is how money the user sends to
    # herself is told apart from money from someone else.
    name: str = Field(max_length=120)


@router.patch(
    "/me", response_model=MeOut, dependencies=[Depends(deny_in_demo)]
)
def update_me(
    body: MeUpdate,
    user: User = Depends(require_auth),
    db: Session = Depends(get_db),
) -> User:
    user.name = " ".join(body.name.split())
    db.commit()
    db.refresh(user)
    return user
