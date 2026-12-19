# Architecture

```mermaid
flowchart LR
 Browser[React + TypeScript PWA] -->|offline| Local[Preliminary rules]
 Browser -->|explicit action| Proxy[Vite preview or nginx]
 Proxy -->|HTTP and WebSocket| API[FastAPI]
 API --> Auth[Session and CSRF]
 API --> NLP[CPU text pipeline]
 API --> Media[Isolated temporary files]
 Browser -->|WebRTC audio| Peer[Trusted member]
 API -->|SDP, ICE and consent| Peer
 Media --> Detector[AASIST-L]
 API --> Live[Bounded PCM queue]
 Live --> Detector
 Live --> ASR[Whisper Tiny worker]
 ASR --> NLP
 Media --> OCR[Tesseract]
 Media --> Audio[Whisper Tiny subprocess]
 API --> Reports[ReportLab]
 API --> SQL[SQLAlchemy 2]
 SQL --> DB[(PostgreSQL)]
 API --> Bench[Benchmark runner]
 Bench --> NLP
```

The UI uses React Router, TanStack Query, React Hook Form, Zod, Motion, Tailwind and CSS variables. Radix handles dialogs, Recharts loads on demand and the service worker precaches static assets. The app shares rule definitions between the browser and Python. Authenticated API data stays out of Cache Storage.

Python modules separate account security, database mappings, trust workflows, analysis routes, training, benchmarks, uploads and reports. FastAPI runs synchronous processing through a thread pool. A process semaphore limits text assessment to two workers, media extraction to one and a mutex serializes benchmarks. The single-server demo sends WebSocket refresh hints after committed writes. Five-second expiry sweeps, request-time checks and a browser countdown cover different latency windows.

```mermaid
sequenceDiagram
 participant M as Requester
 participant S as Server
 participant A as Trusted member A
 participant B as Trusted member B
 M->>S: Analysis ID and approved summary
 S->>S: Lock analysis and snapshot accepted connections
 S-->>A: New request
 S-->>B: New request
 A->>A: Check independently
 A->>S: Versioned confirmation
 S-->>M: One of two
 B->>B: Check independently
 B->>S: Versioned response
 alt Denial
 S-->>M: Conflict and impersonation warning
 else Second confirmation
 S-->>M: Independently confirmed
 else Unable or expired
 S-->>M: Unverified
 end
```
