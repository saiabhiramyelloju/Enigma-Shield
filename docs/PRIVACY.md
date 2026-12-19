# What happens to a message

```mermaid
flowchart TD
 A[Paste or choose a file] --> B[Browser memory]
 S[Web share] --> C[Temporary worker memory]
 C -->|Review accepted| B
 C -->|Discard or timeout| D[Release]
 B --> E[Local preliminary screening]
 B -->|Submit file| F[Server temporary directory]
 F --> G[Extract editable text]
 F --> D
 G --> B
 E -->|Submit text| H[Server assessment]
 H --> I[Transient result]
 H -->|History enabled| J[(Metadata)]
 J -->|Owner approves| K[Shared summary and responses]
 J -->|Delete| D
 K -->|Delete linked analysis| D
 I -->|Opt in| L[PDF with transcript]
```

The browser screens typed text locally. A submitted file goes to the configured API server for CPU extraction, which may be a different computer. The server deletes per-request temporary files when extraction completes or fails, including timeouts. Normal cleanup cannot guarantee erasure after power loss or of OS-level backups. Extracted text is editable and requires another action to submit. Refreshing the results page removes the in-memory transcript. The PDF excludes text by default. A file saved to Downloads remains under the user's control.

History contains input type, time, rule names, points and generic reasons, score, classifier state and version, processing duration and associated resource measurements. Raw messages, substrings, amounts and original media are excluded. Approved summaries are an explicit exception. Keep them short and avoid names, contact details and financial information. The requesting user can see member decisions. Members see only the requester's name, approved summary, timing, aggregate state and their own vote.

Saved assessments persist until individually deleted, cleared or removed by account deletion. Linked requests and responses cascade. Turning history off affects future assessments and removes the saved reference needed for verification or reports. Generic notifications, audit events, contacts, sessions and benchmark metadata are account records, separate from history. Metadata export covers saved assessments only. Theme preference can persist in browser storage. The service worker caches application assets, including a fictional fixture, and ignores API routes.

A browser share is held temporarily in service-worker memory. The app asks for review before loading it, then for a separate action before server processing. A worker restart or expiry can discard an unopened share. Paste or upload manually if this happens.

Live Protection streams selected microphone audio or a separately authorized incoming WebRTC track to the configured server. Both sides see the consent state. Withdrawal stops further analysis, but cannot recall text already displayed. Session audio stays in memory. The rolling transcript stays on the page until replaced or closed. Verify with family submits the displayed transcript or claim for review, and sharing a summary is a separate action. Saved audio assessments can include model version, uncalibrated logits, quality, timing, and an explanation. These findings appear in owner PDFs. See [voice handling](VOICE_PROTECTION.md).
