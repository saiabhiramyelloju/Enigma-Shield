# Voice protection

## Run and demonstrate

Use the [Windows install and migration commands](../README.md#optional-local-tools) once. On the prepared Windows machine start from the project folder with `.\start.ps1`. Use [the local demo](http://127.0.0.1:5173/demo) with fictional details only.

- **Upload** → Scam Analyzer → Voice → choose a recording → Analyze recording. Check the editable words, the preliminary language rules and the acoustic finding. Select Analyze message for the full risk engine and recommended actions. With history enabled, Download PDF includes acoustic limitations and omits transcript text by default.
- **Microphone** → Live Protection → select the input → Start Live Protection. Obtain everyone's consent first. After permission, the waveform and level reflect the input. The first complete window takes about four seconds to capture, followed by processing and possible cold loading. Stop Live Protection or leave the page to release the microphone.
- **Call** → use two independent browser profiles, one signed in as Maya and one as Ravi. On Maya's Live Protection page choose Call Ravi Rao → Call with microphone. On Ravi's screen choose Accept call or Reject call. The latest connected tab receives the ring. Use headphones. Mute, Unmute and End call control the WebRTC connection.
- **Incoming audio** → Maya chooses Request caller analysis. Only if Ravi chooses Allow voice analysis will the app connect Ravi's incoming audio track to Maya's analysis worklet. Ravi sees the sharing indicator and can withdraw consent. Reverse analysis requires a separate grant. Ending monitoring leaves the call available. Leaving Live Protection during a call ends the call.
- **Verification** → use Verify with family to stop capture and the call and submit the current transcript or typed claim to the existing review flow. The summary requires separate approval before sharing. Contact saved family member provides a separate call to an accepted connection. For high stakes, verify using an independently known number.

Live Protection cannot access a cellular call or audio inside another app. Speech and language analysis can each fail. Never treat a low score or a familiar voice as confirmation.

## Model and inference

The [official NAVER AASIST repository](https://github.com/clovaai/aasist/tree/a04c9863f63d44471dde8a6abcb3b082b07cd1d1) supplies the [architecture](../backend/app/ai/aasist/AASIST.py), [AASIST-L configuration](../backend/app/ai/aasist/AASIST-L.conf) and [checkpoint](https://raw.githubusercontent.com/clovaai/aasist/a04c9863f63d44471dde8a6abcb3b082b07cd1d1/models/weights/AASIST-L.pth). The upstream [MIT license](../backend/app/ai/aasist/LICENSE) and [notice](../backend/app/ai/aasist/NOTICE) accompany the source. We do not use the separate t-DCF evaluation package mentioned in the notice. Review upstream terms before redistribution. No recordings or trained weights are included in Git.

The [installer](../scripts/install_detector.py) checks 426,428 bytes and SHA-256 `814331d088032bb4c3fa61cc014789eadeed464209dd094ab3a2dd6ffbdce27a`. It verifies strict compatibility of 85,306 parameters. CPU PyTorch 2.8.0 loads the state dictionary with weights_only, eval mode and inference_mode. The server loads the network lazily with two intra-op threads. Availability checks dependencies, configuration presence and checkpoint integrity. A runtime failure disables subsequent inference until restart. Set ACOUSTIC_ENABLED=0 to disable this model. The optional Whisper model weights are independent.

[Upstream labels](https://github.com/clovaai/aasist/blob/a04c9863f63d44471dde8a6abcb3b082b07cd1d1/data_utils.py) map spoof to class 0 and bona fide to class 1. [Upstream evaluation](https://github.com/clovaai/aasist/blob/a04c9863f63d44471dde8a6abcb3b082b07cd1d1/main.py) uses the class 1 output. The UI exposes its median logit and the median difference between spoof and bona fide logits. Neither is a probability.

- PyAV supplies mono 16,000 Hz float PCM in the range −1 to 1. There is no peak normalization. The 64,600-sample model input covers 4.0375 seconds. The hop is 32,000 samples. Short usable recordings repeat to the model length as in the upstream implementation. The uploaded file path also includes a final aligned window if at least half a second remains.
- An RMS below 0.00015 indicates silence. Silero VAD via faster-whisper requires at least 0.8 seconds of speech in at least 1.5 seconds of audio for the detector. Missing speech yields Insufficient audio. Over 2.5% clipped samples or RMS below 0.002 on speech yields Inconclusive. These are input quality gates. Only learned logits determine the acoustic vote.
- The experimental decision uses the larger logit, with a tie inconclusive. At least two thirds of usable votes must agree for an aggregate label. Otherwise evidence is mixed. A live alert needs two spoof votes among the three most recent informative windows. A lone positive stays inconclusive. A live session retains the warning even if a later window is silent. Measurements in a forwarded live assessment describe the latest window and recent votes.
- Whisper Tiny runs locally on CPU for live windows with at least 0.4 seconds of speech, or attempts transcription when VAD fails. Exact token overlaps are merged into a rolling 5,000-character transcript. Partial words may be repeated or missed. The [existing risk engine](RISK_SCORING.md) scores the text. The highest score and its evidence remain visible. Financial demand at 30 or higher, or any high risk score of at least 60, triggers a language alert. A simultaneous acoustic alert raises a combined warning. Dismissing an alert leaves evidence visible. Audio votes never subtract from or raise the language score.

## Transport, privacy and limits

Use a single FastAPI process. Signaling and consent state live in memory. The authenticated same-origin /api/ws/calls socket relays offers, answers, ICE, ringing and permission events only between accepted contacts. WebRTC carries the call. The authenticated /api/ws/protection socket accepts source=microphone outside a call or source=remote with the call ID and an active direction-specific grant. Withdrawal closes the monitoring channel. Work already executing in a native library may finish, but subsequent reports are suppressed. The browser receives JSON assessments and stats. Live audio is never written to disk by this service. Uploaded files use temporary directories. A signed owner-bound receipt carries acoustic metadata for 30 minutes and permits an edited transcript. It does not certify that the text corresponds to the recording.

AudioWorklet posts mono signed 16-bit PCM in 200 ms frames. A browser backlog over 32,000 bytes stops monitoring. A server rate budget, ten-second input timeout, one stream per user, two total streams, one pending window per stream and one worker each for acoustic and speech inference limit load. Stale pending windows are replaced or discarded after 2.5 seconds. Metrics cover complete windows. Latency starts when a window is assembled on the server. Live CPU time and RSS include other work in the same process. The startup script also bounds WebSocket messages and queues. Models stay cached between sessions. Idle pages do not capture or run inference.

### Two devices and HTTPS

Use localhost on one computer. On a trusted LAN, serve the production frontend and API through a single HTTPS reverse proxy with a certificate trusted by **both** devices. Keep PostgreSQL and Uvicorn on loopback. Set PUBLIC_ORIGIN to the exact HTTPS origin without a trailing slash, SECURE_COOKIES=1, and restart. Open that origin on both devices. Plain HTTP at a LAN IP does not provide the secure context required by these browser media APIs. With a locally trusted Caddy internal CA, an example proxy for a hostname resolving to the server is

```caddyfile
shield.home.arpa {
    tls internal
    handle /api/* {
        reverse_proxy 127.0.0.1:8000
    }
    handle {
        reverse_proxy 127.0.0.1:5173 {
            header_up Host 127.0.0.1:5173
        }
    }
}
```

Forward WebSocket upgrades, preserve the original Origin header and use WSS. Allow peer connectivity on the trusted network. Client isolation or restrictive NAT can prevent a direct path. ICE_SERVERS defaults to an empty list. An optional .env example for an operator-controlled STUN and TURN service is

```dotenv
ICE_SERVERS='[{"urls":"stun:relay.example.org:3478"},{"urls":"turns:relay.example.org:5349","username":"temporary-user","credential":"temporary-credential"}]'
```

Use real service details and short-lived credentials. This list is sent to authenticated browsers. Keep relay secrets out of Git. Disable public demo access outside a controlled demonstration. Physical LAN devices, TURN and this example proxy were not tested.

## Reproduce the evaluation

From the project root with optional models installed, use these PowerShell commands. The data source is the [public ASVspoof 2019 Logical Access mirror](https://huggingface.co/datasets/SpeechAntiSpoofingBenchmarks/ASVspoof2019_LA). Check applicable dataset terms before reuse. The script selects the first 14 items of each class among the first 100 test rows. It stores files in the ignored .runtime/asv2019 directory, including two WAV inputs for Chromium. The evaluation command replaces the [recorded measurements](../backend/model_artifacts/voice_evaluation.json), which include file identifiers, checksums, per-item results and all paired runs.

```powershell
.\.venv\Scripts\python.exe scripts\fetch_voice_samples.py
Push-Location backend
..\.venv\Scripts\python.exe -m app.ai.voice_benchmark
Pop-Location
```

| Input | Human false positives | Spoof false negatives | Abstentions |
|---|---:|---:|---:|
| 28 source clips | 0/14 | 0/13 | 1 spoof |
| Same clips after local 24 kbps Opus encoding | 2/14 | 0/13 | 1 spoof |

Rates use decided clips only. Silence, seeded white noise and a half-second excerpt all returned Insufficient audio without neural acoustic inference. The sample is small and comes from the model's benchmark domain. A looped human clip in Chromium also triggered a false live warning. Modern clones, compression, room acoustics, accents, unfamiliar languages and speakerphone playback can change outcomes. No live threshold has been validated for telephone use. Neither identity nor real-world accuracy can be inferred from this experiment.

The acoustic-only CPU comparison used the same 35.924 seconds in both conditions, with six seconds of silence after each of four clips. Continuous mode invokes the network even on quiet windows for benchmarking only. Both modes include quality checks. Run order alternates, and values below are medians of three runs per mode after warm-up.

| Measure | Continuous | Adaptive |
|---|---:|---:|
| Windows received | 17 | 17 |
| Network calls | 17 | 9 |
| Skipped for silence or insufficient speech | 0 | 8 |
| Of those, silent | 0 | 5 |
| Process CPU time | 14.844 s | 8.750 s |
| Wall time | 8.901 s | 5.044 s |
| Mean inference per call | 516.1 ms | 542.6 ms |
| Process RSS after pass | 991.99 MiB | 992.00 MiB |
| Wall time / audio duration | 0.248 | 0.140 |

This run used 47.1% fewer calls and 41.1% less process CPU time. That reflects the inserted silence. Memory is sampled after each pass. Electricity and carbon were not measured. Standalone model load plus first inference took 3.15 seconds. One cold live observation took 9.41 seconds after assembly and dropped three stale windows. A warm WebRTC observation took 1.63 seconds including transcription and 0.69 seconds for acoustic inference. Latency varies with load and concurrent sessions.
