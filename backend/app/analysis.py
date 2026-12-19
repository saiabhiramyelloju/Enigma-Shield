import time, psutil
from typing import Literal
from fastapi import APIRouter, Depends, Response, UploadFile
from sqlalchemy import select, delete, func
from pydantic import Field
from .db import (
    User,
    Session,
    database,
    Analysis,
    Emergency,
    Resource,
    Connection,
    Benchmark,
    now,
)
from .security import Data, current, require, limit
from .ai.engine import assess, workers, MODEL
from .ai import receipts
import json
from .ai.engine import ROOT
from .ai.benchmark import benchmark, mutex
from .family import fields, people, visible
from .media import extract, availability
from .reports import pdf
from .mail import BODY

router = APIRouter(prefix="/api")


class Message(Data):
    text: str = Field(min_length=2, max_length=5000, pattern=r"\S")
    input_type: Literal["Text", "Image", "Audio"] = "Text"
    acoustic_receipt: str | None = Field(None, max_length=8192)


class Settings(Data):
    history_enabled: bool | None = None
    preferred_theme: Literal["dark", "light", "system"] | None = None


class Transcript(Data):
    text: str = Field(min_length=1, max_length=5000)


def owned(db, u, key):
    a = db.get(Analysis, key)
    require(a and a.user_id == u.id, "Analysis unavailable.", 404)
    return a


def summary(a):
    return dict(
        **fields(
            a,
            "id",
            "input_type",
            "risk_score",
            "risk_level",
            "classifier_result",
            "model_version",
            "processing_time",
            "created_at",
        ),
        indicators=a.detected_indicators,
        acoustic=a.acoustic,
    )


def history(db, u):
    return (
        select(Analysis)
        .where(Analysis.user_id == u.id)
        .order_by(Analysis.created_at.desc())
    )


def status(db, a):
    e = db.scalar(
        select(Emergency)
        .where(Emergency.analysis_id == a.id)
        .order_by(Emergency.created_at.desc())
    )
    if not e:
        return "Not requested"
    return "Expired" if e.status == "Pending" and e.expires_at <= now() else e.status


@router.post("/analyze/text")
def analyze(body: Message, u: User = Depends(current), db: Session = Depends(database)):
    limit(("analysis", u.id), 60)
    with workers:
        t = time.perf_counter()
        cpu = time.process_time()
        r = assess(body.text)
        ms = (time.perf_counter() - t) * 1000
        cpu_ms = (time.process_time() - cpu) * 1000
    a = Analysis(
        user_id=u.id,
        input_type=body.input_type,
        acoustic=receipts.verify(u.id, body.acoustic_receipt)
        if body.input_type == "Audio"
        else None,
        risk_score=r["risk_score"],
        risk_level=r["risk_level"],
        detected_indicators=[
            {k: x[k] for k in ("name", "reason", "points")} for x in r["indicators"]
        ],
        classifier_result=r["classifier_result"],
        model_version=r["model_version"],
        processing_time=ms,
    )
    if u.history_enabled:
        db.add(a)
        db.flush()
        db.add(
            Resource(
                analysis_id=a.id,
                inference_used=r["inference_used"],
                cpu_time=cpu_ms,
                elapsed_time=ms,
                memory_usage=psutil.Process().memory_info().rss,
                processing_type=body.input_type,
            )
        )
        db.commit()
    return {**summary(a), **r, "status": "Not requested"}


@router.post("/analyze/{kind}")
def upload(
    kind: Literal["audio", "image"], file: UploadFile, u: User = Depends(current)
):
    limit(("media", u.id), 10)
    data = extract(file, kind)
    if kind == "audio":
        data["acoustic_receipt"] = receipts.issue(u.id, data["acoustic"])
    return data


@router.get("/analyses")
@router.get("/privacy/export")
def analyses(u: User = Depends(current), db: Session = Depends(database)):
    return [summary(a) for a in db.scalars(history(db, u))]


@router.get("/analyses/{key}")
def detail(key: str, u: User = Depends(current), db: Session = Depends(database)):
    a = owned(db, u, key)
    return {**summary(a), "status": status(db, a)}


@router.delete("/analyses/{key}")
def remove(key: str, u: User = Depends(current), db: Session = Depends(database)):
    db.delete(owned(db, u, key))
    db.commit()
    return {"ok": True}


def report(db, u, key, text=None):
    a = owned(db, u, key)
    return Response(
        content=pdf(a, status(db, a), text),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="Shield-{key}.pdf"'},
    )


@router.get("/analyses/{key}/report")
def download(key: str, u: User = Depends(current), db: Session = Depends(database)):
    return report(db, u, key)


@router.post("/analyses/{key}/report")
def extended(
    key: str,
    body: Transcript,
    u: User = Depends(current),
    db: Session = Depends(database),
):
    return report(db, u, key, body.text)


@router.get("/privacy")
def privacy(u: User = Depends(current)):
    return {
        "mail_preview": BODY,
        "history_enabled": u.history_enabled,
        "classifier": MODEL.is_file(),
        **availability(),
    }


@router.patch("/privacy")
def preference(
    body: Settings, u: User = Depends(current), db: Session = Depends(database)
):
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(u, k, v)
    db.commit()
    return privacy(u)


@router.delete("/privacy/history")
def clear(u: User = Depends(current), db: Session = Depends(database)):
    db.execute(delete(Analysis).where(Analysis.user_id == u.id))
    db.commit()
    return {"ok": True}


def stats(db, u):
    n, calls, cpu = db.execute(
        select(
            func.count(),
            func.count().filter(Resource.inference_used),
            func.sum(Resource.cpu_time),
        )
        .join(Analysis)
        .where(Analysis.user_id == u.id)
    ).one()
    return dict(screened=n, inferences=calls, cpu_ms=cpu or 0)


@router.get("/dashboard")
def dashboard(u: User = Depends(current), db: Session = Depends(database)):
    risk = dict(
        db.execute(
            select(Analysis.risk_level, func.count())
            .where(Analysis.user_id == u.id)
            .group_by(Analysis.risk_level)
        ).all()
    )
    counts = dict(
        db.execute(
            select(Emergency.status, func.count())
            .where(Emergency.user_id == u.id)
            .group_by(Emergency.status)
        ).all()
    )
    pending = db.scalar(
        select(func.count()).select_from(
            visible(u.id)
            .where(Emergency.status == "Pending", Emergency.expires_at > now())
            .subquery()
        )
    )
    trusted = db.scalar(
        select(func.count()).select_from(
            people(u.id).where(Connection.status == "Accepted").subquery()
        )
    )
    return dict(
        risk=risk,
        pending=pending,
        trusted=trusted,
        confirmed=counts.get("Confirmed", 0),
        conflicts=counts.get("Conflict", 0),
        recent=[summary(a) for a in db.scalars(history(db, u).limit(5))],
        **stats(db, u),
    )


def pack(b):
    return dict(
        id=b.id,
        created_at=b.created_at,
        baseline=b.baseline_results,
        adaptive=b.adaptive_results,
        **b.environment_metadata,
    )


@router.get("/benchmarks/audio/reference")
def reference_audio(u: User = Depends(current)):
    file = ROOT / "model_artifacts/voice_evaluation.json"
    if not file.exists():
        return None
    result = json.loads(file.read_text())
    return dict(
        **result["comparison"]["medians"],
        model_bytes=result["model_bytes"],
        duration_s=result["comparison"]["duration_s"],
    )


@router.post("/benchmarks")
def measure(u: User = Depends(current), db: Session = Depends(database)):
    limit(("bench", u.id), 6)
    require(mutex.acquire(False), "A benchmark is already running.", 429)
    try:
        require(MODEL.exists(), "Train the model first.", 503)
        results = benchmark()
        b = Benchmark(
            user_id=u.id,
            dataset_version=results["version"],
            baseline_results=results.pop("baseline"),
            adaptive_results=results.pop("adaptive"),
            environment_metadata=results,
        )
        db.add(b)
        db.commit()
        return pack(b)
    finally:
        mutex.release()


@router.get("/benchmarks/{key}")
def measured(key: str, u: User = Depends(current), db: Session = Depends(database)):
    b = db.get(Benchmark, key)
    require(b and b.user_id == u.id, "Unknown benchmark.", 404)
    return pack(b)


@router.get("/sustainability")
def sustainability(u: User = Depends(current), db: Session = Depends(database)):
    b = db.scalar(
        select(Benchmark)
        .where(Benchmark.user_id == u.id)
        .order_by(Benchmark.created_at.desc())
    )
    return dict(last=pack(b) if b else None, **stats(db, u))
