"""Encryption at rest for third-party credentials (bank-connection tokens).

Fernet (AES-128-CBC + HMAC-SHA256) with a key from ``BANK_TOKEN_KEY``. The
key lives only in the environment, so a database dump alone can't be turned
into working bank tokens. No key configured means bank connections are off.
"""

from cryptography.fernet import Fernet, InvalidToken

from backend.config import get_settings


class SecretBoxError(RuntimeError):
    """No key configured, or a value that the current key can't open."""


def available() -> bool:
    return bool(get_settings().bank_token_key.strip())


def _fernet() -> Fernet:
    key = get_settings().bank_token_key.strip()
    if not key:
        raise SecretBoxError("BANK_TOKEN_KEY is not set")
    try:
        return Fernet(key.encode())
    except ValueError as exc:
        raise SecretBoxError("BANK_TOKEN_KEY is not a valid Fernet key") from exc


def seal(plain: str) -> str:
    return _fernet().encrypt(plain.encode()).decode()


def open_sealed(sealed: str) -> str:
    try:
        return _fernet().decrypt(sealed.encode()).decode()
    except InvalidToken as exc:
        # The key changed since this was stored: the user has to reconnect.
        raise SecretBoxError("stored token can't be decrypted") from exc
