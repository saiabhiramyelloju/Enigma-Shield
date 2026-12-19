"""Run on public ASVspoof2019 LA evaluation examples only. No user content."""

import json
import statistics
import tempfile
import time
from pathlib import Path

import av
import numpy as np

from . import deepfake_detector as d

samples = d.BASE.parent / ".runtime/asv2019"


def evaluate(rows):
    result = {}
    for label, error in [("bonafide", d.POS), ("spoof", d.NEG)]:
        group = [r for r in rows if r["label"] == label]
        decided = [r for r in group if r["state"] in (d.POS, d.NEG)]
        wrong = sum(r["state"] == error for r in decided)
        result[label] = {
            "total": len(group),
            "decided": len(decided),
            "abstained": len(group) - len(decided),
            "errors": wrong,
            "error_rate": wrong / len(decided) if decided else None,
        }
    return result


def compressed(x):
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "sample.ogg"
        with av.open(str(path), "w") as container:
            output = container.add_stream("libopus", rate=16000)
            output.layout = "mono"
            output.bit_rate = 24000
            for i in range(0, len(x), 3200):
                frame = av.AudioFrame.from_ndarray(
                    (x[i : i + 3200] * 32767).astype(np.int16)[None, :],
                    format="s16",
                    layout="mono",
                )
                frame.sample_rate = 16000
                for packet in output.encode(frame):
                    container.mux(packet)
            for packet in output.encode():
                container.mux(packet)
        return d.decode(path)


def run():
    if not d.available():
        raise RuntimeError("Install detector and optional dependencies first")
    manifest = json.loads((samples / "index.json").read_text())
    decoded = [d.decode(samples / r["file"]) for r in manifest]

    def report(x, meta):
        result = d.analyze_audio(x)
        return {
            **meta,
            **{
                k: result[k]
                for k in [
                    "state",
                    "quality",
                    "windows",
                    "processed",
                    "raw_score",
                    "margin",
                    "inference_ms",
                ]
            },
        }

    start = time.perf_counter()
    d.load_network()
    d.infer(decoded[0])
    warmup = time.perf_counter() - start
    summary = {
        "revision": d.REVISION,
        "model_bytes": d.WEIGHTS.stat().st_size,
        "load_and_first_call_s": warmup,
    }
    for kind in ("source", "opus_24kbps"):
        rows = [
            report(compressed(x) if kind != "source" else x, r)
            for x, r in zip(decoded, manifest)
        ]
        summary[kind] = {"summary": evaluate(rows), "rows": rows}
        print(kind, summary[kind]["summary"], flush=True)
    silence = np.zeros(d.WINDOW, np.float32)
    summary["controls"] = {
        kind: report(x, {})
        for kind, x in [
            ("silence", silence),
            (
                "noise",
                np.random.default_rng(26).normal(0, 0.025, d.WINDOW).astype(np.float32),
            ),
            ("short", decoded[0][:8000]),
        ]
    }
    # Paired experiment, original speech with explicitly inserted quiet intervals.
    signal = np.concatenate(
        [
            np.concatenate([decoded[i], np.zeros(d.RATE * 6, np.float32)])
            for i in [0, 1, 14, 15]
        ]
    )
    runs = {"continuous": [], "adaptive": []}
    for i in range(3):
        for key in list(runs) if i % 2 == 0 else list(reversed(runs)):
            r = d.analyze_audio(signal, key == "continuous")
            if r["state"] == d.OFF:
                raise RuntimeError("Inference failed")
            runs[key].append(
                {
                    **{
                        k: r[k]
                        for k in [
                            "windows",
                            "processed",
                            "skipped",
                            "silent_skipped",
                            "cpu_ms",
                            "memory_mb",
                            "real_time_factor",
                            "processing_ms",
                            "inference_ms",
                        ]
                    },
                    "ms_per_call": r["inference_ms"] / max(1, r["processed"]),
                }
            )
    summary["comparison"] = {
        "duration_s": len(signal) / d.RATE,
        "runs": runs,
        "medians": {
            k: {
                field: statistics.median(x[field] for x in series)
                for field in series[0]
            }
            for k, series in runs.items()
        },
    }
    print(summary["comparison"]["medians"])
    (d.BASE / "model_artifacts/voice_evaluation.json").write_text(
        json.dumps(summary, indent=2) + "\n"
    )


if __name__ == "__main__":
    run()
