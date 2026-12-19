from pathlib import Path
import io, shutil, subprocess, sys, tempfile, os, json
from importlib.util import find_spec
from threading import BoundedSemaphore
from fastapi import UploadFile, HTTPException
from PIL import Image, ImageOps
from .ai import deepfake_detector as detector
from .ai.engine import ROOT
from .security import require

MAX = 10 * 1024 * 1024
OCR = ROOT.parent / "scripts/ocr.cjs"
VOICE = ROOT / "models/tiny"
media_slot = BoundedSemaphore(1)


def availability():
    acoustic = detector.available()
    return dict(
        ocr=bool(
            shutil.which("tesseract")
            or (OCR.parent / "node_modules/tesseract.js").exists()
        ),
        audio=bool(find_spec("faster_whisper") and (VOICE / "model.bin").exists()),
        deepfake="AASIST-L · Experimental"
        if acoustic
        else "AASIST-L · Model unavailable",
        acoustic=acoustic,
    )


def image(data, tmp):
    require(len(data) <= 5 * 1024 * 1024, "Images must be 5 MB or smaller.", 413)
    with Image.open(io.BytesIO(data), formats=["JPEG", "PNG", "WEBP"]) as im:
        require(
            max(im.size) <= 5000
            and im.width * im.height <= 12000000
            and not getattr(im, "is_animated", False),
            "Use a still image up to 12 MP and 5000 px per side.",
            422,
        )
        path = tmp / "clean.png"
        ImageOps.autocontrast(ImageOps.grayscale(ImageOps.exif_transpose(im))).save(
            path
        )
    if shutil.which("tesseract"):
        import pytesseract

        return pytesseract.image_to_string(str(path), timeout=30, config="--psm 6")
    require(availability()["ocr"], "Install local Tesseract or paste the text.", 503)
    return subprocess.run(
        ["node", str(OCR), str(path)], capture_output=True, timeout=40, check=True
    ).stdout.decode("utf8")


def audio(data, tmp, ext):
    path = tmp / ("voice." + ext)
    path.write_bytes(data)
    try:
        x = detector.decode(path, ext)
    except ValueError:
        raise HTTPException(422, "Use a valid audio recording up to two minutes long.")
    acoustic = detector.analyze_audio(x)
    data = {"acoustic": acoustic, "text": "", "warning": None}
    if not availability()["audio"]:
        if acoustic["state"] in (detector.OFF, detector.SHORT):
            raise HTTPException(
                503, "Whisper Tiny unavailable. Enter a transcript manually."
            )
        data["warning"] = (
            "Whisper unavailable. Review the acoustic result or enter a transcript."
        )
        return data
    if acoustic["state"] == detector.SHORT and acoustic["quality"] in (
        "Silent",
        "No speech",
    ):
        data["warning"] = "No speech detected. Check the recording."
        return data
    try:
        result = subprocess.run(
            [sys.executable, str(ROOT / "app/transcribe.py"), str(path), str(VOICE)],
            capture_output=True,
            timeout=150,
            check=True,
            env={**os.environ, "HF_HUB_OFFLINE": "1", "PYTHONIOENCODING": "utf-8"},
        )
        value = json.loads(result.stdout).strip()
        data["text"] = value[:5000]
        if len(value) < 20 or len(value) > 5000:
            data["warning"] = "Check the transcript for missing speech."
    except (subprocess.SubprocessError, ValueError):
        data["warning"] = "Transcription unavailable. Enter the words manually."
    return data


def extract(file: UploadFile, kind):
    ext = Path(file.filename or "").suffix.lower().lstrip(".")
    require(
        ext
        in (
            ["jpg", "jpeg", "png", "webp"]
            if kind == "image"
            else ["wav", "mp3", "m4a", "webm", "ogg"]
        ),
        "Unsupported file format.",
        422,
    )
    require(
        media_slot.acquire(blocking=False),
        "The local processor is busy. Retry shortly.",
        429,
    )
    try:
        data = file.file.read(MAX + 1)
        require(0 < len(data) <= MAX, "Use a non-empty file up to 10 MB.", 413)
        with tempfile.TemporaryDirectory(prefix="enigma-") as tmp:
            if kind == "audio":
                return audio(data, Path(tmp), ext)
            value = image(data, Path(tmp)).strip()
            return {
                "text": value[:5000],
                "warning": "Extraction may be incomplete. Check and edit the text."
                if len(value) < 20 or len(value) > 5000 or value.count("�") > 1
                else None,
            }
    except HTTPException:
        raise
    except (subprocess.TimeoutExpired, RuntimeError):
        raise HTTPException(
            408, "Extraction did not finish. Try a shorter file or paste text."
        )
    except Exception:
        raise HTTPException(
            422, "Cannot read that file. Check its contents or paste text."
        )
    finally:
        file.file.close()
        media_slot.release()
