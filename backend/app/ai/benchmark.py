import csv, statistics, time, platform, json
import psutil
from threading import Lock
from .engine import assess, classifier, metrics, ROOT, MODEL, VERSION, THRESHOLD

mutex = Lock()


def reduction(base, new):
    return 100 * (base - new) / base if base else None


def benchmark():
    if not classifier():
        raise RuntimeError("Train classifier first")
    with (ROOT / "datasets/messages.csv").open(encoding="utf8") as f:
        rows = [r for r in csv.DictReader(f) if r["split"] == "test"]
    proc = psutil.Process()

    def run(always):
        predictions = []
        lat = []
        rss = calls = 0
        cpu = time.process_time()
        wall = time.perf_counter()
        for r in rows:
            t = time.perf_counter()
            a = assess(r["text"], always=always)
            lat.append((time.perf_counter() - t) * 1000)
            predictions.append(int(a["risk_score"] >= 30))
            calls += int(a["inference_used"])
            rss = max(rss, proc.memory_info().rss)
        return dict(
            samples=len(rows),
            screenings=len(rows),
            calls=calls,
            wall_ms=(time.perf_counter() - wall) * 1000,
            cpu_ms=(time.process_time() - cpu) * 1000,
            mean_ms=statistics.mean(lat),
            p95_ms=statistics.quantiles(lat, n=100, method="inclusive")[94],
            peak_mb=rss / 1048576,
            **metrics([int(r["label"]) for r in rows], predictions),
        )

    run(True)
    run(False)
    runs = {True: [], False: []}
    for i in range(5):
        for mode in [True, False] if i % 2 == 0 else [False, True]:
            runs[mode].append(run(mode))

    def summary(seq):
        return {
            k: statistics.median([r[k] for r in seq])
            if isinstance(v, (float, int))
            else v
            for k, v in seq[0].items()
        }

    b, a = summary(runs[True]), summary(runs[False])
    return dict(
        baseline=b,
        adaptive=a,
        version=VERSION,
        threshold=THRESHOLD,
        model_bytes=MODEL.stat().st_size,
        environment=platform.system()
        + " "
        + platform.machine()
        + " • Python "
        + platform.python_version(),
        avoided=b["calls"] - a["calls"],
        call_reduction=reduction(b["calls"], a["calls"]),
        cpu_reduction=reduction(b["cpu_ms"], a["cpu_ms"]),
    )


if __name__ == "__main__":
    output = json.dumps(benchmark(), indent=2)
    (MODEL.parent / "benchmark.json").write_text(output, encoding="utf8")
    print(output)
