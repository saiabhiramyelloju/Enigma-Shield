# Windows benchmark

Recorded on this Windows AMD64 host with Python 3.12.12 and the 28,847-byte synthetic-en-1 classifier. The standalone run used ML_THRESHOLD=10. The [raw measurements](../backend/model_artifacts/benchmark.json) can be regenerated. The dashboard records its own live runs and will differ.

| Measure | Always-on | Adaptive |
|---|---:|---:|
| Held-out messages | 60 | 60 |
| Rule screenings | 60 | 60 |
| ML calls | 60 | 42 |
| Process CPU, ms | 93.750 | 78.125 |
| Wall time, ms | 101.761 | 73.201 |
| Mean latency, ms | 1.666 | 1.199 |
| P95 latency, ms | 2.526 | 2.648 |
| Peak sampled RSS, MiB | 118.602 | 118.621 |
| Recall | 100% | 100% |
| False-positive rate | 50.00% | 16.67% |
| False-negative rate | 0% | 0% |
| F1 | 0.727 | 0.889 |
| True negatives / false positives | 18 / 18 | 30 / 6 |
| False negatives / true positives | 0 / 24 | 0 / 24 |

The median adaptive pass avoided 18 model calls (30%) and used 16.67% less process CPU time. Its P95 was 0.122 ms higher and sampled peak RSS was 0.019 MiB higher. The CPU difference is small relative to the timer granularity. Five warm measurements are indicative only. The apparent advantage in false positives is specific to this small synthetic set.

Energy measurement unavailable on this device. See [method](SUSTAINABILITY.md).
