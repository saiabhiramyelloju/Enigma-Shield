"""Bound streaming samples per user, drop stale work and never persist audio."""

import asyncio
import re
import time
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from contextlib import suppress
from functools import lru_cache

import numpy as np
import psutil
import base64
import binascii
from fastapi import APIRouter, Depends, WebSocket
from pydantic import Field
from .security import Data, current, limit, require

from . import calls, media
from .ai import deepfake_detector as d
from .ai import receipts
from .ai.engine import assess, workers

router = APIRouter(prefix="/api")
# Two slots total, one speech worker and one acoustic worker. No upload or stream owns an unbounded queue.
acoustic_pool = ThreadPoolExecutor(1, thread_name_prefix="acoustic")
speech_pool = ThreadPoolExecutor(1, thread_name_prefix="language")
active = set()


@lru_cache(maxsize=1)
def whisper():
    from ctranslate2 import get_supported_compute_types
    from faster_whisper import WhisperModel

    return WhisperModel(
        str(media.VOICE),
        device="cpu",
        compute_type="int8"
        if "int8" in get_supported_compute_types("cpu")
        else "float32",
        local_files_only=True,
        cpu_threads=2,
        num_workers=1,
    )


def transcribe(x):
    if not media.availability()["audio"]:
        return None
    try:
        segments, _ = whisper().transcribe(
            x, beam_size=1, condition_on_previous_text=False, vad_filter=False
        )
        return " ".join(
            s.text.strip() for s in segments if s.no_speech_prob < 0.65
        ).strip()
    except Exception:  # noqa: BLE001 - allow acoustic scoring through ASR runtime failures
        return None


def combine(previous, new):
    a, b = previous.split(), new.split()

    def tokens(words):
        return [re.sub(r"[^\w]", "", w.lower()) for w in words]

    for count in range(min(len(a), len(b), 28), 0, -1):
        if tokens(a[-count:]) == tokens(b[:count]):
            b = b[count:]
            break
    return " ".join(a + b)[-5000:]


def language(text):
    with workers:
        r = assess(text)
    return {
        "score": r["risk_score"],
        "level": r["risk_level"],
        "evidence": [
            {
                "name": i["name"],
                "phrase": r["text"][i["start"] : i["end"]]
                if "start" in i
                else "Classifier review",
            }
            for i in r["indicators"]
        ],
    }


class Protection:
    def __init__(self):
        self.recent = deque(maxlen=3)
        self.text = ""
        self.peak = None
        self.sustained = False
        self.pressure = False
        self.stats = {
            "received": 0,
            "processed": 0,
            "skipped": 0,
            "silent_skipped": 0,
            "dropped": 0,
            "cpu_ms": 0.0,
        }

    async def evaluate(self, x, person):
        loop = asyncio.get_running_loop()
        t = time.perf_counter()
        cpu = time.process_time()
        try:
            q, seconds = await loop.run_in_executor(acoustic_pool, d.quality, x)
        except Exception:  # noqa: BLE001 - keep transcription available if VAD fails
            q, seconds = "Unknown", 0.0
        sound = loop.run_in_executor(
            acoustic_pool,
            d.analyze_window,
            x,
            False,
            (q, seconds) if q != "Unknown" else None,
        )
        speech = (
            loop.run_in_executor(speech_pool, transcribe, x)
            if seconds >= 0.4 or q == "Unknown"
            else None
        )
        row = await sound
        text = await speech if speech else ""
        if text:
            self.text = combine(self.text, text)
            risk = await loop.run_in_executor(None, language, self.text)
            if not self.peak or risk["score"] >= self.peak["score"]:
                self.peak = risk
            names = {i["name"] for i in risk["evidence"]}
            if ("Financial demand" in names and risk["score"] >= 30) or risk[
                "score"
            ] >= 60:
                self.pressure = True
        if row["state"] in (d.POS, d.NEG):
            self.recent.append(row)
            if sum(i["state"] == d.POS for i in self.recent) >= 2:
                self.sustained = True
        current = (
            d.aggregate(list(self.recent))
            if self.recent and row["state"] in (d.POS, d.NEG)
            else row.copy()
        )
        if len(self.recent) == 1 and current["state"] == d.POS:
            current.update(
                state=d.UNCERTAIN,
                explanation="One flagged window. Waiting for another informative window.",
            )
        self.stats["processed"] += row["processed"]
        self.stats["skipped"] += row["skipped"]
        if row["quality"] == "Silent":
            self.stats["silent_skipped"] += row["skipped"]
        self.stats["cpu_ms"] += (time.process_time() - cpu) * 1000
        elapsed = time.perf_counter() - t
        current.update(processing_ms=elapsed * 1000, windows=len(self.recent))
        return {
            "acoustic": current,
            "acoustic_receipt": receipts.issue(person, current),
            "transcript": self.text,
            "risk": self.peak,
            "language_available": text is not None and media.availability()["audio"],
            "acoustic_warning": self.sustained,
            "language_warning": self.pressure,
            "stats": {
                **self.stats,
                "latency_ms": elapsed * 1000,
                "inference_ms": row["inference_ms"],
                "memory_mb": psutil.Process().memory_info().rss / 1048576,
                "real_time_factor": elapsed / (d.WINDOW / d.RATE),
            },
        }


class MicWindow(Data):
    pcm: str = Field(min_length=1, max_length=172268)
    context: str | None = Field(None, max_length=131072)


@router.post("/voice/window")
async def mic_window(body: MicWindow, user=Depends(current)):
    """One 16 kHz PCM microphone window. No server affinity or saved audio."""
    person = user.id
    limit(("voice-window", person), 48)
    require(not calls.active.get(person), "End the call before monitoring the microphone.", 409)
    try:
        raw = base64.b64decode(body.pcm, validate=True)
    except (ValueError, binascii.Error):
        raw = b""
    require(len(raw) == d.WINDOW * 2, "Expected a 64600-sample microphone window.", 422)
    session = Protection()
    scope = "mic-window:" + person
    previous = receipts.verify(scope, body.context)
    if previous:
        session.recent.extend(previous["recent"])
        session.text = previous["text"]
        session.peak = previous["peak"]
        session.sustained = previous["sustained"]
        session.pressure = previous["pressure"]
        session.stats.update(previous["stats"])
    session.stats["received"] += 1
    require(person not in active and len(active) < 2, "Analysis busy. Please retry.", 429)
    active.add(person)
    try:
        x = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768
        result = await session.evaluate(x, person)
        result["context"] = receipts.issue(scope, {
            "recent": list(session.recent), "text": session.text,
            "peak": session.peak, "sustained": session.sustained,
            "pressure": session.pressure, "stats": session.stats,
        })
        return result
    finally:
        active.discard(person)


@router.websocket("/ws/protection")
async def monitor(ws: WebSocket):
    person = await calls.authenticate(ws)
    if not person or person in active or len(active) >= 2:
        return await ws.close(1008)
    source = ws.query_params.get("source")
    call_id = ws.query_params.get("call")

    def allowed():
        if source == "microphone":
            return not calls.active.get(person)
        call = calls.active.get(person)
        return (
            source == "remote"
            and call
            and call.id == call_id
            and person in call.allowed
            and call.accepted
        )

    if not allowed():
        return await ws.close(1008)
    active.add(person)
    if source == "remote":
        calls.analyzers[person] = (call_id, ws)
    samples = bytearray()
    pending = asyncio.Queue(maxsize=1)
    session = Protection()

    async def reader():
        last = time.monotonic()
        budget = 2 * d.RATE * 2
        while True:
            chunk = await asyncio.wait_for(ws.receive_bytes(), 10)
            if not allowed() or not chunk or len(chunk) % 2 or len(chunk) > 16000:
                return
            now = time.monotonic()
            budget = min(64000, budget + int((now - last) * 33600)) - len(chunk)
            last = now
            if budget < 0:
                return
            samples.extend(chunk)
            if len(samples) >= 2 * d.WINDOW:
                session.stats["received"] += 1
                if pending.full():
                    pending.get_nowait()
                    session.stats["dropped"] += 1
                pending.put_nowait((now, bytes(samples[: d.WINDOW * 2])))
                del samples[: d.HOP * 2]

    async def processor():
        while True:
            stamp, packet = await pending.get()
            if await calls.authenticate(ws) != person or not allowed():
                return
            if time.monotonic() - stamp > 2.5:
                session.stats["dropped"] += 1
                continue
            x = np.frombuffer(packet, dtype="<i2").astype(np.float32) / 32768
            report = await session.evaluate(x, person)
            if not allowed():
                return
            report["stats"]["latency_ms"] = (time.monotonic() - stamp) * 1000
            await asyncio.wait_for(ws.send_json(report), 4)

    tasks = []
    try:
        await ws.accept()
        tasks = [asyncio.create_task(reader()), asyncio.create_task(processor())]
        await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        samples.clear()
        if source == "remote":
            calls.analyzers.pop(person, None)
        active.discard(person)
        with suppress(Exception):
            await ws.close()
