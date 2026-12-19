# Measuring selective inference

```mermaid
flowchart LR
 A[Reviewed text] --> B[Lightweight rules]
 B --> C{Always-on mode?}
 C -->|yes| D[Run classifier]
 C -->|no| E{Threshold or safety cue?}
 E -->|yes| D
 E -->|no| F[Keep rule evidence]
 D --> G[Apply review floor]
 F --> H[Decision]
 G --> H
 H --> I[Compare compute and errors]
```

The default ML_THRESHOLD is 10 points. An emergency-only match or specific payment and coercion terms can also route a message for classification. If the local model is absent, rule screening continues. Review-only routing can miss threats where the language carries no matching cue. Tune with representative validation data before relying on the result. OCR and uploaded speech processing only run for their corresponding submissions. Live capture requires an explicit start or consent and uses cached workers. Upload transcription runs in a time-limited subprocess using INT8 where supported and releases memory on exit. Static PWA assets are cached. The API does not receive each keystroke.

For a repeatable comparison run `python -m app.ai.benchmark` in backend or use Run Live Benchmark. One warm-up per pipeline precedes five measured passes per mode. The first mode alternates between pairs. Both see the same 60 held-out rows in identical order and use the same positive decision threshold of 30. Baseline includes the same rules plus an ML call on every message.

Medians summarize each metric independently. Wall time uses perf_counter and process CPU uses process_time. Each sample's assessment time excludes the memory probe. P95 uses inclusive quantiles. Peak memory is the largest psutil process RSS sampled after assessments within a pass. It can miss brief allocation spikes. The model stays warm in both pipelines. OS CPU timer resolution, thermal changes and unrelated server activity can influence results. These measurements exclude training, media processing and frontend rendering.

For calls and CPU, reduction is 100 × (baseline − adaptive) / baseline. A zero baseline yields unavailable. Negative reductions are retained. Quality uses known synthetic labels. The comparison does not establish lower electricity consumption. Energy measurement unavailable on this device.

Potential contributions include efficient workload design for SDG 7, accessible CPU infrastructure for SDG 9, deliberate use of compute and storage for SDG 12, and measurement groundwork for SDG 13. Electrical and carbon claims would need calibrated power readings, a defined boundary, an idle baseline and appropriate grid factors.

The [paired audio experiment](VOICE_PROTECTION.md) measures processing with and without silence skipping on identical input. The Sustainability page displays recorded medians separately from the text benchmark.
