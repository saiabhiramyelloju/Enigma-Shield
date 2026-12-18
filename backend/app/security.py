import os, hashlib, hmac, secrets, time
from datetime import timedelta
from collections import defaultdict, deque
from threading import Lock
from fastapi import Depends, HTTPException, Request, Response, APIRouter
from sqlalchemy import select, update
from pydantic import BaseModel, EmailStr, Field, ConfigDict
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from .db import User, Session, Login, Audit, database, now

secret = os.environ["APP_SECRET"].encode()
secure = os.getenv("SECURE_COOKIES") == "1"
origins = {
    f"http://{host}:{port}"
    for host in ["localhost", "127.0.0.1"]
    for port in [os.getenv("WEB_PORT", "5173"), os.getenv("API_PORT", "8000")]
}
if os.getenv("PUBLIC_ORIGIN"):
    origins.add(os.environ["PUBLIC_ORIGIN"])
router = APIRouter(prefix="/api/auth")
hasher = PasswordHasher()
dummy = hasher.hash(secrets.token_hex(16))
hits = defaultdict(deque)
gate = Lock()


def require(condition, message="Access denied", code=403):
    if not condition:
        raise HTTPException(code, message)


def limit(key, n=12, seconds=60):
    with gate:
        t = time.monotonic()
        if len(hits) > 2048:
            for k in list(hits):
                if not hits[k] or hits[k][-1] < t - 600:
                    hits.pop(k)
        q = hits[key]
        while q and q[0] < t - seconds:
            q.popleft()
        require(len(q) < n, "Too many attempts. Please try again later.", 429)
        q.append(t)


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def csrf(token):
    return hmac.digest(secret, token.encode(), "sha256").hex()


def lookup(db, token):
    return db.scalar(
        select(Login).where(
            Login.token_hash == digest(token),
            Login.expires_at > now(),
            Login.revoked_at.is_(None),
        )
    )


def current(request: Request, db: Session = Depends(database)):
    token = request.cookies.get("shield", "")
    login = lookup(db, token)
    require(login, "Sign in to continue.", 401)
    if request.method not in ("GET", "HEAD"):
        require(
            hmac.compare_digest(request.headers.get("x-csrf", ""), csrf(token)),
            "Refresh this page to renew your session.",
        )
    request.state.login_id = login.id
    return db.get(User, login.user_id)


class Data(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Credentials(Data):
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)


class Profile(Data):
    full_name: str = Field(min_length=2, max_length=80, pattern=r"\S")
    phone: str | None = Field(None, pattern=r"^([+0-9 ()-]{6,24})?$")


class Registration(Credentials, Profile):
    confirm: str


class Password(Data):
    password: str = Field(max_length=128)


class Change(Password):
    new_password: str = Field(min_length=10, max_length=128)


def public(user, token):
    return dict(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        phone=user.phone,
        history_enabled=user.history_enabled,
        preferred_theme=user.preferred_theme,
        demo=user.demo,
        csrf=csrf(token),
    )


def start(db, user, res):
    token = secrets.token_urlsafe(32)
    db.add(
        Login(
            user_id=user.id,
            token_hash=digest(token),
            expires_at=now() + timedelta(hours=8),
        )
    )
    db.add(Audit(user_id=user.id, event_type="session_started"))
    db.commit()
    res.set_cookie(
        "shield", token, max_age=28800, secure=secure, httponly=True, samesite="strict"
    )
    return public(user, token)


def valid(user, password):
    try:
        return hasher.verify(user.password_hash if user else dummy, password) and bool(
            user
        )
    except VerificationError:
        return False


@router.post("/register", status_code=201)
def register(
    body: Registration, request: Request, res: Response, db: Session = Depends(database)
):
    limit(("register", request.client.host), 15)
    require(body.confirm == body.password, "Passwords must match.", 422)
    email = body.email.lower()
    require(
        not db.scalar(select(User).where(User.email == email)),
        "Email already registered.",
        409,
    )
    user = User(
        email=email,
        full_name=body.full_name.strip(),
        phone=body.phone,
        password_hash=hasher.hash(body.password),
    )
    db.add(user)
    db.flush()
    return start(db, user, res)


@router.post("/login")
def login(
    body: Credentials, request: Request, res: Response, db: Session = Depends(database)
):
    limit(("address", request.client.host), 60)
    limit(("email", body.email.lower()), 12)
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    require(valid(user, body.password), "Email or password incorrect.", 401)
    require(
        not user.demo or os.getenv("DEMO_ENABLED") == "1", "Demo accounts disabled."
    )
    return start(db, user, res)


@router.get("/me")
def me(request: Request, user: User = Depends(current)):
    return public(user, request.cookies["shield"])


@router.patch("/profile")
def profile(
    body: Profile,
    request: Request,
    user: User = Depends(current),
    db: Session = Depends(database),
):
    require(not user.demo, "Demo profiles are read-only.")
    user.full_name = body.full_name.strip()
    user.phone = body.phone
    db.commit()
    return public(user, request.cookies["shield"])


@router.post("/logout")
def logout(
    request: Request,
    res: Response,
    user: User = Depends(current),
    db: Session = Depends(database),
):
    db.get(Login, request.state.login_id).revoked_at = now()
    db.commit()
    res.delete_cookie("shield")
    return {"ok": True}


@router.delete("/sessions")
def revoke(user: User = Depends(current), db: Session = Depends(database)):
    db.execute(
        update(Login)
        .where(Login.user_id == user.id, Login.revoked_at.is_(None))
        .values(revoked_at=now())
    )
    db.commit()
    return {"ok": True}


@router.post("/password")
def password(
    body: Change, user: User = Depends(current), db: Session = Depends(database)
):
    limit(("password", user.id))
    require(
        not user.demo and valid(user, body.password),
        "Check your current password. Demo credentials are fixed.",
    )
    user.password_hash = hasher.hash(body.new_password)
    return revoke(user, db)


@router.delete("/account")
def remove(
    body: Password, user: User = Depends(current), db: Session = Depends(database)
):
    limit(("password", user.id))
    require(
        not user.demo and valid(user, body.password),
        "Password incorrect or protected demo account.",
    )
    db.delete(user)
    db.commit()
    return {"ok": True}
