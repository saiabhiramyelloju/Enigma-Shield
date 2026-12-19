# Questions from judges

**What is the innovation?**  
The evidence view explains pressure in the message and hands off a user-approved summary for independent checks. A high-risk claim cannot reach confirmed status with only one account.

**Why not just call the person back?**  
Calling a known number remains a good first step. The circle provides a way to collect multiple independent responses and expose contradictions when the alleged caller is hard to reach.

**How does the system compare with spam filters or voice detectors?**  
Sender reputation, acoustic analysis and conversational evidence address different signals. This prototype analyzes language and coordinates human verification. It cannot establish the caller's identity.

**How does it help sustainability?**  
The router avoids some classifier runs and does no OCR or transcription unless explicitly requested. The live comparison measures workload, time, memory and quality on the same data. No electricity or carbon savings are claimed.

**Is it feasible on an ordinary laptop?**  
The text model is 28,847 bytes. Inference runs on CPU, and the optional multilingual speech model uses INT8 on the demo machine. Full memory use includes the Python runtime and libraries.

**How strong is the AI?**  
The standalone model reached 58.33% accuracy on 60 synthetic held-out variants. The rules-plus-model adaptive review decision reached 90% on that set. There are only ten held-out template families. No real-world detection claim follows.

**What about false alarms?**  
The measured adaptive pipeline flagged six benign examples. Genuine emergencies can involve pressure. The app asks for factual checks, avoids accusations and permits an unable-to-verify response.

**Does it recognize cloned voices?**  
AASIST-L screens for possible synthetic speech. Whisper transcribes it independently. [Our small evaluation](VOICE_PROTECTION.md) found errors after compression and during browser playback. A convincing voice never substitutes for verification.

**Is computation always cheaper?**  
No. The controlled adaptive run used fewer calls and lower median CPU time, while P95 latency and sampled memory were slightly higher. The live run can vary.

**What data is kept?**  
By default, indicators and scores plus voluntarily approved summaries. Original audio, screenshots and raw text are absent from history. Owners can disable history or delete it.

**Can one person vote twice?**  
Each versioned request is tied to existing accepted connections. Row locks and a unique member/request constraint prevent duplicate responses. Distinct accounts cannot prove distinct humans. Identity proofing would be needed for higher assurance.

**Does it work offline?**  
Installed browser rules can screen text locally. Verification and final analysis need the server.

**How would it scale?**  
Keep transactional state in PostgreSQL, move intensive jobs to bounded workers and replace in-process notifications and throttling with shared infrastructure. Add abuse monitoring and investigate latency under concurrent traffic.

**Is it commercially viable?**  
A possible pilot is an opt-in family safety service or a financial institution's digital-literacy program. Adoption, accessibility, operational cost and willingness to pay still need research.

**Could banks integrate it later?**  
A future opt-in education or warning link could open a separate verification experience. This demo handles no funds, credentials or transactions.
