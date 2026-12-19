import asyncio
import io
import json

import numpy as np
import pytest
from app import live, media
from app.ai import deepfake_detector as detector
from app.security import origins
from pypdf import PdfReader
from starlette.websockets import WebSocketDisconnect

samples = detector.BASE.parent / ".runtime/asv2019"


def test_weights_are_required(monkeypatch, tmp_path):
    path = tmp_path / "invalid.pth"
    monkeypatch.setattr(detector, "WEIGHTS", path)
    for size in (0, 426428):
        if size:
            path.write_bytes(bytes(size))
        assert not media.availability()["acoustic"]
        row = detector.analyze_window(np.zeros(detector.WINDOW, dtype=np.float32))
        assert row["state"] == detector.OFF and row["raw_score"] is None


def test_bounds_and_overlap():
    x = np.arange(detector.WINDOW + 2 * detector.HOP)
    assert [w[0] for w in detector.windows(x)] == [0, 32000, 64000]
    assert (
        live.combine("Please send money", "send money now") == "Please send money now"
    )


def test_monitor_needs_origin_session_and_grant(accounts):
    a = accounts()
    for path, origin in [
        ("calls", "https://example.org"),
        ("protection?source=microphone", "https://example.org"),
        ("protection?source=remote&call=unknown", next(iter(origins))),
    ]:
        with (
            pytest.raises(WebSocketDisconnect),
            a.websocket_connect("/api/ws/" + path, headers={"origin": origin}),
        ):
            pytest.fail("Unauthorised WebSocket accepted")
    a.cookies.clear()
    with (
        pytest.raises(WebSocketDisconnect),
        a.websocket_connect("/api/ws/calls", headers={"origin": next(iter(origins))}),
    ):
        pytest.fail("Anonymous signaling")


def test_acoustic_outage_preserves_pressure(monkeypatch):
    monkeypatch.setenv("ACOUSTIC_ENABLED", "0")
    monkeypatch.setattr(detector, "quality", lambda x: ("Usable", 3.0))
    monkeypatch.setattr(
        live,
        "transcribe",
        lambda x: "This is an emergency. Send money immediately. Don't tell anyone.",
    )
    session = live.Protection()
    result = asyncio.run(
        session.evaluate(np.zeros(detector.WINDOW, np.float32), "owner")
    )
    assert result["acoustic"]["state"] == detector.OFF
    assert result["language_warning"] and result["risk"]["score"] >= 30
    assert not result["acoustic_warning"]
    assert result["acoustic_receipt"]


@pytest.mark.skipif(
    not detector.available() or not (samples / "index.json").exists(),
    reason="Optional ASVspoof samples and model required",
)
def test_real_inference_and_sustained_alert(monkeypatch):
    manifest = json.loads((samples / "index.json").read_text())
    x = detector.decode(samples / manifest[15]["file"])
    assert manifest[15]["label"] == "spoof"
    fragment = np.resize(x, detector.WINDOW)

    async def check():
        session = live.Protection()
        one = await session.evaluate(fragment, "test")
        assert (
            not one["acoustic_warning"]
            and one["acoustic"]["state"] == detector.UNCERTAIN
        )
        # Exercise the policy separately from ASR accuracy with a known pressure phrase.
        monkeypatch.setattr(
            live, "transcribe", lambda x: "Send money immediately. Do not tell anyone."
        )
        two = await session.evaluate(fragment, "test")
        assert two["language_warning"]
        assert two["acoustic_warning"] and two["acoustic"]["state"] == detector.POS
        assert two["acoustic"]["margin"] > 0
        quiet = await session.evaluate(np.zeros_like(fragment), "test")
        assert (
            quiet["acoustic_warning"] and quiet["acoustic"]["state"] == detector.SHORT
        )
        assert quiet["stats"]["skipped"] == quiet["stats"]["silent_skipped"] == 1

    asyncio.run(check())


@pytest.mark.skipif(
    not detector.available()
    or not media.availability()["audio"]
    or not (samples / "human.wav").exists(),
    reason="Optional speech models and samples required",
)
def test_upload_review_and_pdf(accounts):
    a, b = accounts(), accounts()
    r = a.post(
        "/api/analyze/audio",
        files={"file": ("speech.wav", (samples / "human.wav").read_bytes())},
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["text"].strip()
    assert data["acoustic"]["state"] == detector.NEG
    assert data["acoustic"]["raw_score"] is not None
    body = {
        "input_type": "Audio",
        "text": data["text"],
        "acoustic_receipt": data["acoustic_receipt"],
    }
    assert b.post("/api/analyze/text", json=body).status_code == 422
    assert (
        a.post(
            "/api/analyze/text", json={**body, "acoustic_receipt": "bad"}
        ).status_code
        == 422
    )
    result = a.post("/api/analyze/text", json=body).json()
    assert result["acoustic"] == data["acoustic"]
    pdf = a.get("/api/analyses/" + result["id"] + "/report")
    text = " ".join(
        page.extract_text() for page in PdfReader(io.BytesIO(pdf.content)).pages
    )
    assert "AASIST-L" in text and "uncalibrated" in text
