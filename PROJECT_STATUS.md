# Enigma Shield · Project status

The Windows prototype is installed and running locally. Open [the demo](http://127.0.0.1:5173/demo). Start again with `.\start.ps1` from the project root after stopping the current application. See [README](README.md) for installation and [the judging guide](docs/DEMO_GUIDE.md) for the three-minute walkthrough.

## Implemented

- Twelve routed views including registration and login, dashboard, text and media analyzer, evidence, family, verification, history, privacy, settings, demo and sustainability. Responsive dark and light themes, mobile navigation, reduced motion and an installable production PWA.
- Local PostgreSQL with Alembic schema, Argon2id sessions, CSRF checks, consented connections, versioned votes, two-person high-risk quorum, denial override, expiry, notifications and PDF reports.
- Reproducible 360-message synthetic dataset, grouped training, hybrid scoring, real OCR, Whisper Tiny INT8, live benchmark, editable extraction and offline browser rules.
- Windows setup and startup exercised. Linux and Compose configurations included. Optional SMTP configuration is disabled. No external deployment, emails, financial functionality or automated access to private apps.

## Installed locally

Python 3.12.12 in .venv, Node 24.22.1, project-local PostgreSQL 17.12, Vite 7.3.8, Playwright Chromium, FastAPI 0.168.3, SQLAlchemy 2, scikit-learn 1.10.0, PyAV 16.1.0, Tesseract.js with English data, faster-whisper 1.2.1 and local Tiny multilingual weights. Exact versions live in frontend/package-lock.json, scripts/package-lock.json and backend/requirements*.lock. Models, secrets, database data and dependencies are ignored.

## Verification

39 checks passed across Pytest, Vitest and Playwright. TypeScript and production build succeeded. The browser runs leave fictional assessments, verification history, notifications and benchmark records on demo accounts. The controlled adaptive pass used 42 rather than 60 classifier calls and 78.125 ms versus 93.750 ms process CPU. See [test report](docs/TEST_REPORT.md), [model results](docs/AI_MODEL.md) and [benchmark](docs/BENCHMARK_RESULTS.md).

## Pending and limitations

The text model is experimental and synthetic-only. No evaluated deepfake detector was available. Real speech accuracy remains unmeasured. ARTEMIS was absent and ADB listed no Android device, so native share-sheet and physical device coverage are pending. The web fallback was approved. Docker, Linux, Wi-Fi access and external SMTP delivery are unverified. There is no energy sensor integration. The next verification task is an authorized Android installation and share-sheet run with a fictional screenshot and a consented voice recording.
