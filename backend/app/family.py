import base64
import binascii
import io
import wave
from fastapi.responses import Response as AudioResponse
from sqlalchemy import Column, ForeignKey, LargeBinary, String, delete
from .db import Base
from datetime import timedelta
from typing import Literal
from fastapi import Depends, APIRouter
from pydantic import EmailStr, Field
from sqlalchemy import or_, select
from .db import (
    Session,
    User,
    Connection,
    Analysis,
    Emergency,
    Recipient,
    Response,
    Notification,
    Audit,
    now,
    database,
)
from .security import current, Data, limit, require

router = APIRouter(prefix="/api")


def notify(db, person, message, ref):
    db.add(Notification(user_id=person, notification_type=message, reference_id=ref))
    db.info.setdefault("notify", set()).add(person)


def people(uid):
    return select(Connection).where(
        or_(Connection.requester_id == uid, Connection.recipient_id == uid)
    )


def other(c, uid):
    return c.requester_id if c.recipient_id == uid else c.recipient_id


def fields(obj, *keys):
    return {k: getattr(obj, k) for k in keys}


class Invite(Data):
    email: EmailStr
    relationship: Literal[
        "Father", "Mother", "Brother", "Sister", "Spouse", "Guardian", "Friend", "Other"
    ]


class FamilyAudio(Base):
    __tablename__ = "emergency_audio"
    request_id = Column(String(32), ForeignKey("emergency_requests.id", ondelete="CASCADE"), primary_key=True)
    pcm = Column(LargeBinary, nullable=False)


def decode_clip(value):
    try:
        raw = base64.b64decode(value, validate=True)
    except (ValueError, binascii.Error):
        raw = b""
    require(0 < len(raw) <= 2880000 and len(raw) % 2 == 0,
            "Invalid audio. Use a recording up to two minutes.", 422)
    return raw


def as_wav(raw):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as out:
        out.setparams((1, 2, 12000, 0, "NONE", "not compressed"))
        out.writeframes(raw)
    return buf.getvalue()


class RequestBody(Data):
    audio_pcm: str | None = Field(None, max_length=3840000)
    analysis_id: str
    share_report: bool = Field(False, strict=True)
    summary: str = Field(min_length=5, max_length=240, pattern=r"\S")


class Vote(Data):
    version: str
    response: Literal["Confirm", "Deny", "Unable"]


@router.get("/contacts")
def contacts(u: User = Depends(current), db: Session = Depends(database)):
    return [
        dict(
            **fields(c, "id", "relationship", "status", "accepted_at"),
            incoming=c.recipient_id == u.id,
            name=db.get(User, other(c, u.id)).full_name,
        )
        for c in db.scalars(people(u.id).order_by(Connection.created_at.desc()))
    ]


@router.post("/contacts/invite")
def invite(body: Invite, u: User = Depends(current), db: Session = Depends(database)):
    limit(("invite", u.id))
    friend = db.scalar(select(User).where(User.email == body.email.lower()))
    require(
        friend and friend.demo == u.demo,
        "Choose a registered account in the same demo or personal space.",
        404,
    )
    require(friend.id != u.id, "You cannot invite yourself.", 422)
    c = Connection(
        requester_id=u.id,
        recipient_id=friend.id,
        pair=":".join(sorted([u.id, friend.id])),
        relationship=body.relationship,
    )
    db.add(c)
    db.flush()
    notify(db, friend.id, "Family invitation", c.id)
    db.commit()
    return {"id": c.id}


@router.post("/contacts/{key}/{decision}")
def decide(
    key: str,
    decision: Literal["accept", "decline"],
    u: User = Depends(current),
    db: Session = Depends(database),
):
    c = db.scalar(select(Connection).where(Connection.id == key).with_for_update())
    require(c and c.recipient_id == u.id and c.status == "Pending")
    if decision == "accept":
        c.accepted_at = now()
        c.status = "Accepted"
        notify(db, c.requester_id, "Family invitation accepted", key)
    else:
        db.delete(c)
    db.commit()
    return {"ok": True}


@router.delete("/contacts/{key}")
def disconnect(key: str, u: User = Depends(current), db: Session = Depends(database)):
    c = db.scalar(people(u.id).where(Connection.id == key).with_for_update())
    require(c)
    db.delete(c)
    db.commit()
    return {"ok": True}


def recipients(db, key):
    return list(
        db.scalars(select(Recipient.trusted_user_id).where(Recipient.request_id == key))
    )


def announce(db, e, message):
    for p in [e.user_id, *recipients(db, e.id)]:
        notify(db, p, message, e.id)


def purge_audio(db):
    closed = select(Emergency.id).where(or_(
        Emergency.expires_at <= now(),
        Emergency.status.notin_(("Pending", "Confirmed")),
    ))
    db.execute(delete(FamilyAudio).where(FamilyAudio.request_id.in_(closed))
               .execution_options(synchronize_session=False))


def expire(db):
    purge_audio(db)
    for e in db.scalars(
        select(Emergency)
        .where(Emergency.status == "Pending", Emergency.expires_at <= now())
        .with_for_update(skip_locked=True)
    ):
        e.status = "Expired"
        announce(db, e, "Verification timed out")
    db.commit()


def visible(uid):
    return select(Emergency).where(
        or_(
            Emergency.user_id == uid,
            Emergency.id.in_(
                select(Recipient.request_id).where(Recipient.trusted_user_id == uid)
            ),
        )
    )


def shared_report(db, e, uid, targets):
    if (
        not e.share_report
        or e.status not in ("Pending", "Confirmed")
        or e.expires_at <= now()
        or (uid != e.user_id and uid not in targets)
    ):
        return None
    a = db.get(Analysis, e.analysis_id)
    if not a or a.user_id != e.user_id:
        return None
    return dict(
        **fields(a, "input_type", "risk_score", "risk_level", "created_at"),
        indicators=[
            {key: item[key] for key in ("name", "reason", "points")}
            for item in a.detected_indicators
        ],
        voice_state=(a.acoustic or {}).get("state") if a.input_type == "Audio" else None,
    )


def describe(db, e, uid):
    targets = recipients(db, e.id)
    report = shared_report(db, e, uid, targets)
    owned = e.user_id == uid
    votes = list(db.scalars(select(Response).where(Response.request_id == e.id)))
    return dict(
        **fields(
            e,
            "id",
            "approved_summary",
            "request_version",
            "required_confirmations",
            "expires_at",
            "created_at",
        ),
        status="Expired"
        if e.expires_at <= now() and e.status == "Pending"
        else e.status,
        owner=owned,
        analysis_id=e.analysis_id if owned else None,
        requester=db.get(User, e.user_id).full_name,
        eligible=len(targets),
        report=report,
        has_audio=bool(report and report["input_type"] == "Audio" and db.scalar(
            select(FamilyAudio.request_id).where(FamilyAudio.request_id == e.id)
        )),
        confirmations=sum(v.response == "Confirm" for v in votes),
        mine=next((v.response for v in votes if v.trusted_user_id == uid), None),
        votes=[
            dict(name=db.get(User, v.trusted_user_id).full_name, response=v.response)
            for v in votes
        ]
        if owned
        else [],
    )


@router.post("/emergencies")
def create(
    body: RequestBody, u: User = Depends(current), db: Session = Depends(database)
):
    limit(("request", u.id))
    a = db.scalar(
        select(Analysis)
        .where(Analysis.id == body.analysis_id, Analysis.user_id == u.id)
        .with_for_update()
    )
    require(a, "Analysis unavailable.", 404)
    clip = None
    if a.input_type == "Audio":
        require(body.share_report and body.audio_pcm,
                "Voice verification requires both the report and recording. "
                "Upload the audio again and choose Send report and audio.", 422)
    if body.audio_pcm is not None:
        require(body.share_report and a.input_type == "Audio",
                "Audio must accompany a voice report.", 422)
        clip = decode_clip(body.audio_pcm)
    prior = db.scalar(
        select(Emergency)
        .where(Emergency.analysis_id == a.id)
        .order_by(Emergency.created_at.desc())
    )
    require(
        not prior
        or prior.status in ("Cancelled", "Expired")
        or (prior.status == "Pending" and prior.expires_at <= now()),
        "An active or resolved request already exists for this analysis.",
        409,
    )
    when = now()
    trusted = list(
        db.scalars(
            people(u.id)
            .where(Connection.status == "Accepted", Connection.accepted_at < when)
            .with_for_update()
        )
    )
    e = Emergency(
        user_id=u.id,
        analysis_id=a.id,
        approved_summary=body.summary.strip(),
        share_report=body.share_report,
        required_confirmations=2 if a.risk_score >= 60 else 1,
        created_at=when,
        expires_at=when + timedelta(minutes=5),
    )
    db.add(e)
    db.flush()
    if clip is not None:
        require(trusted, "Add an accepted family contact before sharing audio.", 409)
        purge_audio(db)
        db.add(FamilyAudio(request_id=e.id, pcm=clip))
    for c in trusted:
        target = other(c, u.id)
        db.add(Recipient(request_id=e.id, trusted_user_id=target, connection_id=c.id))
        notify(db, target, "New verification request", e.id)
    db.commit()
    return describe(db, e, u.id)


@router.get("/emergencies")
def requests(u: User = Depends(current), db: Session = Depends(database)):
    return [
        describe(db, e, u.id)
        for e in db.scalars(
            visible(u.id).order_by(Emergency.created_at.desc()).limit(100)
        )
    ]


@router.get("/emergencies/{key}/audio")
def playback(key: str, u: User = Depends(current), db: Session = Depends(database)):
    raw = db.scalar(
        select(FamilyAudio.pcm).where(
            FamilyAudio.request_id == key,
            FamilyAudio.request_id.in_(visible(u.id).with_only_columns(Emergency.id).where(
                Emergency.share_report.is_(True),
                Emergency.status.in_(("Pending", "Confirmed")),
                Emergency.expires_at > now(),
            )),
        )
    )
    require(raw, "Recording unavailable or expired.", 404)
    return AudioResponse(as_wav(raw), media_type="audio/wav",
                         headers={"Cache-Control": "private, no-store"})


@router.get("/emergencies/{key}")
def single(key: str, u: User = Depends(current), db: Session = Depends(database)):
    e = db.scalar(visible(u.id).where(Emergency.id == key))
    require(e, "Request unavailable.", 404)
    return describe(db, e, u.id)


@router.post("/emergencies/{key}/respond")
def vote(
    key: str, body: Vote, u: User = Depends(current), db: Session = Depends(database)
):
    e = db.scalar(select(Emergency).where(Emergency.id == key).with_for_update())
    require(e and e.user_id != u.id)
    allowed = db.scalar(
        select(Recipient)
        .where(Recipient.request_id == key, Recipient.trusted_user_id == u.id)
        .with_for_update()
    )
    require(allowed, "Only original, still connected contacts may respond.")
    require(
        e.request_version == body.version
        and e.status in ("Pending", "Confirmed")
        and e.expires_at > now(),
        "Request expired, changed or closed.",
        409,
    )
    db.add(
        Response(
            request_id=key,
            trusted_user_id=u.id,
            response=body.response,
            request_version=body.version,
        )
    )
    db.flush()
    count = len(
        list(
            db.scalars(
                select(Response.id).where(
                    Response.request_id == key, Response.response == "Confirm"
                )
            )
        )
    )
    notify(
        db,
        e.user_id,
        {
            "Deny": "Emergency denied • possible impersonation",
            "Confirm": "Emergency confirmation",
            "Unable": "Member unable to verify",
        }[body.response],
        key,
    )
    if body.response == "Deny":
        e.status = "Conflict"
        db.execute(delete(FamilyAudio).where(FamilyAudio.request_id == key))
        announce(db, e, "Conflicting information • do not act")
    elif count >= e.required_confirmations and e.status != "Confirmed":
        e.status = "Confirmed"
        announce(db, e, "Verification complete")
    db.add(Audit(user_id=u.id, event_type="responded"))
    db.commit()
    return describe(db, e, u.id)


@router.post("/emergencies/{key}/cancel")
def cancel(key: str, u: User = Depends(current), db: Session = Depends(database)):
    e = db.scalar(select(Emergency).where(Emergency.id == key).with_for_update())
    require(e and e.user_id == u.id and e.status == "Pending" and e.expires_at > now())
    e.status = "Cancelled"
    db.execute(delete(FamilyAudio).where(FamilyAudio.request_id == key))
    announce(db, e, "Verification cancelled")
    db.commit()
    return {"ok": True}


@router.get("/notifications")
def alerts(u: User = Depends(current), db: Session = Depends(database)):
    return [
        fields(n, "id", "notification_type", "reference_id", "is_read", "created_at")
        for n in db.scalars(
            select(Notification)
            .where(Notification.user_id == u.id)
            .order_by(Notification.created_at.desc())
            .limit(100)
        )
    ]


@router.patch("/notifications/{key}/read")
def read(key: str, u: User = Depends(current), db: Session = Depends(database)):
    n = db.get(Notification, key)
    require(n and n.user_id == u.id)
    n.is_read = True
    db.commit()
    return {"ok": True}
