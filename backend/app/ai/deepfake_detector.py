"""Local anti-spoofing. Scores are logits, never probabilities."""

from __future__ import annotations

import hashlib
import json
import logging
import os
import statistics
import threading
import time
from functools import lru_cache
from importlib.util import find_spec
from pathlib import Path

import av
import numpy as np
import psutil

BASE = Path(__file__).resolve().parents[2]
REVISION = "a04c9863f63d44471dde8a6abcb3b082b07cd1d1"
SHA = "814331d088032bb4c3fa61cc014789eadeed464209dd094ab3a2dd6ffbdce27a"
WEIGHTS = BASE / "models/aasist/AASIST-L.pth"
CONFIG = Path(__file__).parent / "aasist/AASIST-L.conf"
RATE = 16000
WINDOW = 64600
HOP = 32000
POS = "Synthetic speech suspected"
NEG = "No strong synthetic speech indicators"
UNCERTAIN = "Inconclusive"
SHORT = "Insufficient audio"
OFF = "Model unavailable"
_lock = threading.Lock()
_failure = None


def valid_file():
    return (
        WEIGHTS.is_file()
        and WEIGHTS.stat().st_size == 426428
        and hashlib.sha256(WEIGHTS.read_bytes()).hexdigest() == SHA
    )


def available():
    try:
        return bool(
            os.getenv("ACOUSTIC_ENABLED", "1") == "1"
            and not _failure
            and CONFIG.is_file()
            and find_spec("torch")
            and find_spec("faster_whisper")
            and find_spec("onnxruntime")
            and valid_file()
        )
    except OSError:
        return False


@lru_cache(maxsize=1)
def load_network():
    if not valid_file():
        raise ValueError("Missing or invalid official checkpoint")
    import torch

    from .aasist.AASIST import Model

    torch.set_num_threads(2)
    config = json.loads(CONFIG.read_text())["model_config"]
    if config["nb_samp"] != WINDOW:
        raise ValueError("Unexpected AASIST-L configuration")
    net = Model(config).cpu()
    net.load_state_dict(
        torch.load(WEIGHTS, weights_only=True, map_location="cpu"), strict=True
    )
    net.eval()
    return net


def decode(path, ext=None):
    """Decode to the same float PCM scale as soundfile.read, downmix and resample."""
    converter = av.AudioResampler(format="fltp", layout="mono", rate=RATE)
    expected = {
        "wav": "wav",
        "mp3": "mp3",
        "m4a": "mov",
        "webm": "matroska",
        "ogg": "ogg",
        "flac": "flac",
    }
    with av.open(
        str(path),
        options={
            "protocol_whitelist": "file",
            "format_whitelist": "wav,mp3,mov,ogg,matroska,webm,flac",
        },
    ) as stream:
        if (
            (ext and expected[ext] not in stream.format.name.split(","))
            or len(stream.streams.audio) != 1
            or stream.streams.video
        ):
            raise ValueError("Use one audio track in a supported container.")
        parts = []
        duration = 0.0
        for frame in stream.decode(audio=0):
            if frame.sample_rate > 192000 or len(frame.layout.channels) > 8:
                raise ValueError("Unsupported sample format.")
            duration += frame.samples / frame.sample_rate
            if duration > 120.01:
                raise ValueError("Recordings must be two minutes or shorter.")
            parts.extend(f.to_ndarray()[0] for f in converter.resample(frame))
        parts.extend(f.to_ndarray()[0] for f in converter.resample(None))
    if not parts:
        raise ValueError("No audio found.")
    x = np.concatenate(parts).astype(np.float32, copy=False)
    if not np.isfinite(x).all():
        raise ValueError("Invalid samples.")
    return np.clip(x, -1.0, 1.0)


def windows(x):
    if len(x) <= WINDOW:
        yield x
        return
    for start in range(0, len(x) - WINDOW + 1, HOP):
        yield x[start : start + WINDOW]
    if (len(x) - WINDOW) % HOP >= RATE // 2:
        yield x[-WINDOW:]


def quality(x):
    level = float(np.sqrt(np.mean(x * x))) if len(x) else 0.0
    clipped = float(np.mean(np.abs(x) >= 0.999)) if len(x) else 0.0
    if level < 0.00015:
        return "Silent", 0.0
    from faster_whisper.vad import get_speech_timestamps

    spans = get_speech_timestamps(
        x, min_speech_duration_ms=160, min_silence_duration_ms=200, speech_pad_ms=0
    )
    seconds = sum(s["end"] - s["start"] for s in spans) / RATE
    if seconds == 0:
        return "No speech", 0.0
    if len(x) < RATE * 1.5 or seconds < 0.8:
        return "Too little speech", seconds
    if clipped > 0.025:
        return "Clipped", seconds
    if level < 0.002:
        return "Very quiet", seconds
    return "Usable", seconds


def infer(x):
    # Upstream evaluation repeats short clips, without peak or loudness normalization.
    with _lock:
        import torch

        model = load_network()
        signal = np.resize(x, WINDOW) if len(x) < WINDOW else x[:WINDOW]
        with torch.inference_mode():
            _, logits = model(
                torch.from_numpy(np.ascontiguousarray(signal)).reshape(1, WINDOW)
            )
        spoof, bona = logits[0].tolist()
        if not np.isfinite([spoof, bona]).all():
            raise ValueError("Non-finite network output")
        return bona, spoof - bona


def result(state, quality, reason, **extra):
    return {
        "model": "AASIST-L",
        "version": REVISION[:12],
        "state": state,
        "quality": quality,
        "explanation": reason,
        "raw_score": None,
        "margin": None,
        "speech_seconds": 0.0,
        "inference_ms": 0.0,
        "processed": 0,
        "skipped": 0,
        **extra,
    }


def analyze_window(x, continuous=False, prepared=None):
    global _failure
    started = time.perf_counter()
    try:
        q, seconds = prepared or quality(x)
    except Exception:  # noqa: BLE001 - optional VAD runtimes expose vendor-specific failures
        return result(OFF, "Unknown", "Speech activity detection unavailable.")
    base = {"speech_seconds": round(seconds, 3)}
    if not available():
        return result(
            OFF, q, "The CPU model or verified checkpoint is unavailable.", **base
        )
    if q == "Usable" or continuous:
        try:
            t = time.perf_counter()
            raw, margin = infer(x)
            base.update(
                raw_score=raw,
                margin=margin,
                processed=1,
                inference_ms=(time.perf_counter() - t) * 1000,
            )
        except Exception as error:  # noqa: BLE001 - isolate native model failures from language analysis
            _failure = type(error).__name__
            logging.getLogger(__name__).warning(
                "Acoustic inference unavailable (%s)", _failure
            )
            return result(OFF, q, "Acoustic model failed to initialize or run.", **base)
    if q in ("No speech", "Silent", "Too little speech"):
        state, why = SHORT, "More clear speech is needed for assessment."
        base.update(skipped=int(not continuous))
    elif q != "Usable":
        state, why = UNCERTAIN, "Signal quality limits this assessment."
    elif margin > 0:
        state, why = (
            POS,
            "The spoof logit exceeded the bona fide logit. Check independently.",
        )
    elif margin < 0:
        state, why = (
            NEG,
            "The bona fide logit was higher. This cannot establish identity or safety.",
        )
    else:
        state, why = UNCERTAIN, "The model returned equal scores."
    return result(
        state, q, why, processing_ms=(time.perf_counter() - started) * 1000, **base
    )


def aggregate(rows):
    usable = [x for x in rows if x["state"] in (POS, NEG)]
    if not usable:
        return next(
            (x for x in rows if x["state"] == OFF),
            next((x for x in rows if x["state"] == UNCERTAIN), rows[-1]),
        ).copy()
    pos = sum(r["state"] == POS for r in usable)
    out = usable[-1].copy()
    out["raw_score"] = statistics.median(r["raw_score"] for r in usable)
    out["margin"] = statistics.median(r["margin"] for r in usable)
    out["state"] = (
        POS
        if pos * 3 >= len(usable) * 2
        else NEG
        if (len(usable) - pos) * 3 >= len(usable) * 2
        else UNCERTAIN
    )
    out["explanation"] = (
        f"{pos} of {len(usable)} usable windows favored spoof. "
        + ("Mixed evidence. " if out["state"] == UNCERTAIN else "")
        + "Experimental. Verify the speaker independently."
    )
    return out


def analyze_audio(x, continuous=False):
    t = time.perf_counter()
    cpu = time.process_time()
    rows = [analyze_window(w, continuous) for w in windows(x)]
    out = aggregate(rows)
    elapsed = time.perf_counter() - t
    out.update(
        windows=len(rows),
        processed=sum(r["processed"] for r in rows),
        skipped=sum(r["skipped"] for r in rows),
        silent_skipped=sum(r["skipped"] for r in rows if r["quality"] == "Silent"),
        inference_ms=sum(r["inference_ms"] for r in rows),
        processing_ms=elapsed * 1000,
        cpu_ms=(time.process_time() - cpu) * 1000,
        memory_mb=psutil.Process().memory_info().rss / 1048576,
        real_time_factor=elapsed / max(0.001, len(x) / RATE),
        model_bytes=WEIGHTS.stat().st_size if WEIGHTS.is_file() else 0,
    )
    out.pop("speech_seconds", None)
    return out
