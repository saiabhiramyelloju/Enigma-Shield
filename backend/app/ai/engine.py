from pathlib import Path
import json, os, re, unicodedata
from functools import lru_cache
from threading import BoundedSemaphore
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT.parent / ".env")
MODEL = ROOT / "model_artifacts" / "text-v1.joblib"
VERSION = "synthetic-en-1"
RULES = json.loads((ROOT / "app/rules.json").read_text())
THRESHOLD = int(os.getenv("ML_THRESHOLD", "10"))
workers = BoundedSemaphore(2)
aware = re.compile(
    r"\b(never (send|pay|transfer)|don'?t (send|pay|transfer)|do not (send|pay|transfer)|scam(mers?|s)? (say|may|often|alert|warning)|beware of|fraud alert|verify first|avoid sending|warning about|no need to pay)\b"
)


def normalize(text):
    return re.sub(
        r"\s+", " ", unicodedata.normalize("NFKC", text).replace("’", "'")
    ).strip()


def screen(text):
    found = {}
    value = normalize(text)
    for sentence in re.finditer(r"[^.!?;\n]+", value):
        part = sentence[0].lower()
        if aware.search(part):
            continue
        for name, weight, pattern, reason in RULES:
            if name in found:
                continue
            for match in re.finditer(pattern, part):
                if re.search(
                    r"\b(not|isn't|wasn't|no|never|don't|do not) (an? |that |really )?$",
                    part[: match.start()],
                ):
                    continue
                start = sentence.start() + match.start()
                found[name] = dict(
                    name=name,
                    points=weight,
                    reason=reason,
                    start=start,
                    end=start + len(match[0]),
                )
                break
    return value, list(found.values())


@lru_cache(maxsize=1)
def classifier():
    if MODEL.is_file():
        import joblib

        try:
            return joblib.load(MODEL)
        except Exception:
            return None
    return None


def level(score):
    return "High" if score >= 60 else "Medium" if score >= 30 else "Low"


def assess(text, always=False):
    value, evidence = screen(text)
    raw = sum(e["points"] for e in evidence)
    use = (
        always
        or raw >= THRESHOLD
        or bool(evidence)
        and raw == 0
        or bool(
            re.search(
                r"\b(?:gift cards?|voucher|kidnap|ransom|crypto|bitcoin|bail|wire|cash)\b",
                value,
                re.I,
            )
            and not aware.search(value.lower())
        )
    )
    flag = None
    state = "Skipped" if MODEL.exists() else "Unavailable"
    if use:
        model = classifier()
        if model is not None:
            flag = bool(model.predict([value])[0])
            state = "Review" if flag else "No flag"
        else:
            state = "Unavailable"
    score = min(100, max(raw, 30 if flag else 0))
    if score > raw:
        evidence.append(
            dict(
                name="Classifier review",
                points=score - raw,
                reason="Language resembles flagged training examples. Raised to the review threshold only.",
            )
        )
    return dict(
        text=value,
        risk_score=score,
        risk_level=level(score),
        indicators=evidence,
        amounts=re.findall(
            r"(?:[₹$£€]|rs\.?|inr)\s?[\d,.]+|\d[\d,.]*\s?(?:rupees|dollars)",
            value,
            re.I,
        ),
        classifier_result=state,
        model_version=VERSION if state != "Unavailable" else None,
        inference_used=flag is not None,
    )


def ratio(a, b):
    return a / b if b else None


def metrics(y, pred):
    tn = fp = fn = tp = 0
    for a, b in zip(y, pred, strict=True):
        if a and b:
            tp += 1
        elif a:
            fn += 1
        elif b:
            fp += 1
        else:
            tn += 1
    return dict(
        accuracy=ratio(tp + tn, tp + tn + fp + fn),
        precision=ratio(tp, tp + fp),
        recall=ratio(tp, tp + fn),
        f1=ratio(2 * tp, 2 * tp + fp + fn),
        fpr=ratio(fp, tn + fp),
        fnr=ratio(fn, fn + tp),
        confusion=[[tn, fp], [fn, tp]],
    )
