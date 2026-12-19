from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
import io, wave, tempfile
from fastapi.testclient import TestClient
from pypdf import PdfReader
import pytest
from sqlalchemy import select
from app.db import Session, Analysis, Login, Emergency, now
from app.main import app
from app.family import expire
from app.ai import engine
from app.ai.benchmark import reduction
from app import media

danger = "Amma, I met with an accident. I urgently need ₹25,000. Please don't tell Dad and don't call anyone. I'm using my friend's phone."


def connect(a, b):
    r = a.post(
        "/api/contacts/invite", json={"email": b.email, "relationship": "Sister"}
    )
    assert r.status_code == 200, r.text
    key = r.json()["id"]
    assert a.post(f"/api/contacts/{key}/accept").status_code == 403
    assert b.post(f"/api/contacts/{key}/accept").status_code == 200
    return key


def create(a, message=danger):
    result = a.post("/api/analyze/text", json={"text": message}).json()
    r = a.post(
        "/api/emergencies",
        json={"analysis_id": result["id"], "summary": "Check independently please"},
    )
    assert r.status_code == 200, r.text
    return r.json()


def send(user, e, action="Confirm"):
    return user.post(
        "/api/emergencies/" + e["id"] + "/respond",
        json={"response": action, "version": e["request_version"]},
    )


def test_login_logout_and_expiry(accounts):
    a = accounts()
    assert a.get("/api/auth/me").json()["email"] == a.email
    assert a.post("/api/auth/logout").status_code == 200
    assert a.get("/api/dashboard").status_code == 401
    assert (
        a.post(
            "/api/auth/login", json={"email": a.email, "password": "incorrect123"}
        ).status_code
        == 401
    )
    r = a.post("/api/auth/login", json={"email": a.email, "password": "FakeOnly!26"})
    assert r.status_code == 200 and "HttpOnly" in r.headers["set-cookie"]
    with Session() as db:
        for login in db.scalars(select(Login).where(Login.user_id == a.uid)):
            login.expires_at = now() - timedelta(seconds=10)
        db.commit()
    assert a.get("/api/auth/me").status_code == 401


def test_guards(accounts):
    a = accounts()
    assert TestClient(app).post("/api/auth/login", json={}).status_code == 403
    assert (
        a.patch(
            "/api/privacy",
            headers={"X-CSRF": "invalid"},
            json={"history_enabled": False},
        ).status_code
        == 403
    )
    assert (
        a.post(
            "/api/auth/logout", headers={"Origin": "https://invalid.example"}
        ).status_code
        == 403
    )
    assert a.get("/api/analyses").headers["cache-control"].startswith("no-store")
    assert a.post("/api/analyze/text", json={"text": "x" * 5001}).status_code == 422


def test_edit_password_delete(accounts):
    a = accounts()
    assert (
        a.patch("/api/auth/profile", json={"full_name": "Editor"}).json()["full_name"]
        == "Editor"
    )
    assert a.post(
        "/api/auth/password",
        json={"password": "FakeOnly!26", "new_password": "NewPassword26"},
    ).is_success
    assert a.get("/api/auth/me").status_code == 401
    r = a.post("/api/auth/login", json={"email": a.email, "password": "NewPassword26"})
    a.headers["X-CSRF"] = r.json()["csrf"]
    assert a.request(
        "DELETE", "/api/auth/account", json={"password": "NewPassword26"}
    ).is_success
    assert a.get("/api/auth/me").status_code == 401


def test_contacts(accounts):
    a, b = accounts(), accounts()
    assert (
        a.post(
            "/api/contacts/invite", json={"email": a.email, "relationship": "Friend"}
        ).status_code
        == 422
    )
    key = connect(a, b)
    assert (
        b.post(
            "/api/contacts/invite", json={"email": a.email, "relationship": "Brother"}
        ).status_code
        == 409
    )
    assert a.get("/api/dashboard").json()["trusted"] == 1
    assert b.delete("/api/contacts/" + key).is_success
    assert a.get("/api/contacts").json() == []


def test_quorum_replay_and_conflict(accounts):
    a, b, c = accounts(), accounts(), accounts()
    connect(a, b)
    connect(a, c)
    e = create(a)
    assert e["required_confirmations"] == 2
    assert send(a, e).status_code == 403
    assert send(b, dict(e, request_version="wrong")).status_code == 409
    assert send(b, e).json()["status"] == "Pending"
    assert send(b, e).status_code == 409
    assert send(c, e, "Deny").json()["status"] == "Conflict"
    assert a.get("/api/dashboard").json()["conflicts"] == 1
    assert any(
        "denied" in n["notification_type"] for n in a.get("/api/notifications").json()
    )


def test_concurrent_confirmations(accounts):
    a, b, c = accounts(), accounts(), accounts()
    connect(a, b)
    connect(a, c)
    e = create(a)
    with ThreadPoolExecutor(2) as pool:
        out = list(pool.map(lambda u: send(u, e), [b, c]))
    assert all(r.status_code == 200 for r in out)
    final = a.get("/api/emergencies/" + e["id"]).json()
    assert final["confirmations"] == 2 and final["status"] == "Confirmed"


def test_late_denial(accounts):
    a, b, c = accounts(), accounts(), accounts()
    connect(a, b)
    connect(a, c)
    e = create(
        a,
        "There has been an accident. We are at the hospital and urgently need help with medical expenses.",
    )
    assert e["required_confirmations"] == 1
    assert send(b, e).json()["status"] == "Confirmed"
    assert send(c, e, "Deny").json()["status"] == "Conflict"


def test_removed_late_and_unknown(accounts):
    a, b, c = accounts(), accounts(), accounts()
    key = connect(a, b)
    e = create(a)
    assert send(c, e).status_code == 403
    connect(a, c)
    assert send(c, e).status_code == 403
    a.delete("/api/contacts/" + key)
    connect(a, b)
    assert send(b, e).status_code == 403
    assert b.get("/api/emergencies/" + e["id"]).status_code == 404


def test_unable_and_expiry(accounts):
    a, b = accounts(), accounts()
    connect(a, b)
    e = create(a)
    assert send(b, e, "Unable").json()["confirmations"] == 0
    with Session() as db:
        db.get(Emergency, e["id"]).expires_at = now() - timedelta(seconds=1)
        db.commit()
        expire(db)
    assert a.get("/api/emergencies/" + e["id"]).json()["status"] == "Expired"
    assert send(b, e).status_code == 409


def test_privacy_pdf(accounts):
    a, b = accounts(), accounts()
    r = a.post("/api/analyze/text", json={"text": danger}).json()
    assert r["risk_score"] == 75
    key = "/api/analyses/" + r["id"]
    for path in [key, key + "/report"]:
        assert b.get(path).status_code == 404
    assert b.delete(key).status_code == 404
    assert "Amma" not in a.get("/api/privacy/export").text
    with Session() as db:
        assert "25,000" not in str(vars(db.get(Analysis, r["id"])))
    report = a.get(key + "/report")
    assert report.headers["content-type"] == "application/pdf"
    txt = " ".join(
        p.extract_text() for p in PdfReader(io.BytesIO(report.content)).pages
    )
    assert "75/100" in txt and "Amma" not in txt
    custom = a.post(key + "/report", json={"text": danger})
    assert "Amma" in " ".join(
        p.extract_text() for p in PdfReader(io.BytesIO(custom.content)).pages
    )
    assert a.delete(key).is_success
    assert a.get(key).status_code == 404
    create(a)
    assert a.delete("/api/privacy/history").is_success
    assert a.get("/api/emergencies").json() == []
    a.patch("/api/privacy", json={"history_enabled": False})
    assert a.post("/api/analyze/text", json={"text": danger}).json()["id"] is None
    assert a.get("/api/analyses").json() == []


def test_real_ocr_and_cleanup(accounts, monkeypatch, tmp_path):
    a = accounts()
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    image = (engine.ROOT.parent / "frontend/public/sample.png").read_bytes()
    r = a.post("/api/analyze/image", files={"file": ("sample.png", image)})
    assert r.is_success and "urgently" in r.json()["text"], r.text
    assert engine.assess(r.json()["text"])["risk_level"] == "High"
    assert not list(tmp_path.glob("enigma-*"))
    assert (
        a.post(
            "/api/analyze/image", files={"file": ("x.png", b"not an image")}
        ).status_code
        == 422
    )
    assert not list(tmp_path.glob("enigma-*"))


def test_audio_limits_and_cleanup(accounts, monkeypatch, tmp_path):
    a = accounts()
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    monkeypatch.setattr(media, "VOICE", tmp_path)
    for seconds, expected in [(1, 503), (121, 422)]:
        audio = io.BytesIO()
        with wave.open(audio, "wb") as w:
            w.setparams((1, 2, 8000, 0, "NONE", ""))
            w.writeframes(bytes(seconds * 16000))
        r = a.post("/api/analyze/audio", files={"file": ("clip.wav", audio.getvalue())})
        assert r.status_code == expected, r.text
        assert not list(tmp_path.glob("enigma-*"))
    assert (
        a.post(
            "/api/analyze/audio", files={"file": ("invalid.mp3", b"invalid")}
        ).status_code
        == 422
    )


def test_local_whisper_silence(accounts):
    if not media.availability()["audio"]:
        pytest.skip("Optional model not installed")
    a = accounts()
    audio = io.BytesIO()
    with wave.open(audio, "wb") as w:
        w.setparams((1, 2, 16000, 0, "NONE", ""))
        w.writeframes(bytes(64000))
    result = a.post(
        "/api/analyze/audio", files={"file": ("silence.wav", audio.getvalue())}
    )
    assert result.status_code == 200 and not result.json()["text"].strip()


def test_benchmark(accounts):
    a, b = accounts(), accounts()
    assert reduction(0, 1) is None and reduction(1, 2) == -100
    for _ in range(2):
        r = a.post("/api/benchmarks").json()
        base, adapt = r["baseline"], r["adaptive"]
        assert base["calls"] == adapt["screenings"] == 60
        assert r["avoided"] == 60 - adapt["calls"] > 0
        assert r["cpu_reduction"] == reduction(base["cpu_ms"], adapt["cpu_ms"])
        assert a.get("/api/benchmarks/" + r["id"]).json() == r
        assert b.get("/api/benchmarks/" + r["id"]).status_code == 404


@pytest.mark.parametrize(
    "score,expected",
    [
        (0, "Low"),
        (29, "Low"),
        (30, "Medium"),
        (59, "Medium"),
        (60, "High"),
        (100, "High"),
    ],
)
def test_boundaries(score, expected):
    assert engine.level(score) == expected


def test_text_and_fallback(monkeypatch, tmp_path):
    for t in [
        "Amma, I reached college safely. I will call you after class.",
        "Never send money without verifying an emergency.",
        "It is not an emergency.",
    ]:
        assert engine.assess(t)["risk_score"] == 0
    monkeypatch.setattr(engine, "MODEL", tmp_path / "absent")
    engine.classifier.cache_clear()
    r = engine.assess(danger + " Hurry hurry urgently!")
    assert r["risk_score"] == 75 and r["classifier_result"] == "Unavailable"
    engine.classifier.cache_clear()


def test_groups():
    from app.ai.train import dataset

    d = dataset()
    assert d.groupby("group").split.nunique().max() == 1
    assert d.text.nunique() >= 300


def test_family_report_requires_consent_membership_and_active_request(accounts):
    a, b, c = accounts(), accounts(), accounts()
    key = connect(a, b)
    private = create(a)
    assert b.get("/api/emergencies/" + private["id"]).json()["report"] is None
    result = a.post("/api/analyze/text", json={"text": danger}).json()
    e = a.post(
        "/api/emergencies",
        json={
            "analysis_id": result["id"],
            "summary": "Please check the situation",
            "share_report": True,
        },
    ).json()
    url = "/api/emergencies/" + e["id"]
    view = b.get(url).json()
    assert view["analysis_id"] is None
    report = view["report"]
    assert report["risk_score"] == result["risk_score"]
    assert set(report) == {
        "risk_level", "risk_score", "input_type", "created_at", "indicators", "voice_state"
    }
    assert report["indicators"]
    assert all(set(i) == {"name", "reason", "points"} for i in report["indicators"])
    assert "Amma" not in str(report)
    assert b.get("/api/analyses/" + result["id"] + "/report").status_code == 404
    assert c.get(url).status_code == 404
    a.delete("/api/contacts/" + key)
    assert b.get(url).status_code == 404
    with Session() as db:
        db.get(Emergency, e["id"]).expires_at = now() - timedelta(seconds=1)
        db.commit()
    assert a.get(url).json()["report"] is None


def test_family_audio_follows_report_access_and_expires(accounts):
    import base64
    from app.family import FamilyAudio

    a, b, outsider = accounts(), accounts(), accounts()
    connect(a, b)
    result = a.post(
        "/api/analyze/text", json={"text": danger, "input_type": "Audio"}
    ).json()
    raw = b"\x10\x00" * 12000
    payload = dict(
        analysis_id=result["id"],
        summary="Please call independently",
        share_report=True,
        audio_pcm=base64.b64encode(raw).decode(),
    )
    without_clip = {k: v for k, v in payload.items() if k != "audio_pcm"}
    assert a.post("/api/emergencies", json=without_clip).status_code == 422
    assert b.get("/api/emergencies").json() == []
    for bad in ({"share_report": False}, {"audio_pcm": "invalid!"}, {"audio_pcm": None}):
        assert a.post("/api/emergencies", json={**payload, **bad}).status_code == 422
    e = a.post("/api/emergencies", json=payload).json()
    path = "/api/emergencies/" + e["id"]
    inbox = b.get("/api/emergencies").json()
    item = next(x for x in inbox if x["id"] == e["id"])
    assert item["has_audio"] and item["report"]["risk_score"] == result["risk_score"]
    assert "audio_pcm" not in item
    audio = path + "/audio"
    assert outsider.get(audio).status_code == 404
    clip = b.get(audio)
    assert clip.headers["content-type"] == "audio/wav"
    assert "no-store" in clip.headers["cache-control"]
    with wave.open(io.BytesIO(clip.content)) as wav:
        assert wav.getframerate() == 12000 and wav.readframes(12000) == raw
    with Session() as db:
        db.get(Emergency, e["id"]).expires_at = now() - timedelta(seconds=2)
        db.commit()
    assert b.get(audio).status_code == 404
    assert not b.get(path).json()["has_audio"]
    with Session() as db:
        expire(db)
        assert db.get(FamilyAudio, e["id"]) is None
