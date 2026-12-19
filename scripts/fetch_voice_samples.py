"""Optional public research data. Store only in the ignored local runtime."""

import hashlib
import json
import re
import sys
import wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx

dataset = "SpeechAntiSpoofingBenchmarks/ASVspoof2019_LA"
root = Path(__file__).resolve().parents[1] / ".runtime" / "asv2019"
root.mkdir(exist_ok=True, parents=True)
with httpx.Client(follow_redirects=True, timeout=60) as client:
    rows = (
        client.get(
            "https://datasets-server.huggingface.co/rows",
            params={
                "dataset": dataset,
                "config": "default",
                "split": "test",
                "offset": 0,
                "length": 100,
            },
        )
        .raise_for_status()
        .json()
    )
    names = rows["features"][2]["type"]["names"]
    assert names == ["bonafide", "spoof"]

    def fetch(record):
        r = record["row"]
        item = r["audio"][0]
        name = r["path"]
        assert re.fullmatch(r"LA_E_[0-9]+\.flac", name)
        assert item["src"].startswith(
            "https://datasets-server.huggingface.co/cached-assets/" + dataset + "/"
        )
        out = root / (name.split(".")[0] + ".audio")
        if not out.exists():
            resp = client.get(item["src"])
            if not resp.is_success:
                raise RuntimeError(f"Sample {name} unavailable: {resp.status_code}")
            out.write_bytes(resp.content)
        return {
            "index": record["row_idx"],
            "id": name,
            "label": names[r["label"]],
            "file": out.name,
            "format": item["type"],
            "sha256": hashlib.sha256(out.read_bytes()).hexdigest(),
        }

    selected = [
        r
        for label in (0, 1)
        for r in [x for x in rows["rows"] if x["row"]["label"] == label][:14]
    ]
    with ThreadPoolExecutor(4) as pool:
        results = list(pool.map(fetch, selected))
    (root / "index.json").write_text(json.dumps(results, indent=2))
    print(len(results), results[0])

# Chromium virtual audio inputs for reproducible browser checks.
sys.path.insert(0, str(root.parents[1] / "backend"))
from app.ai.deepfake_detector import decode

for stem, index in [("human", 0), ("spoof", 15)]:
    pcm = decode(root / results[index]["file"])
    with wave.open(str(root / (stem + ".wav")), "wb") as w:
        w.setparams((1, 2, 16000, 0, "NONE", ""))
        w.writeframes((pcm * 32767).astype("<i2").tobytes())
