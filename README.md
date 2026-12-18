# Enigma Shield

**Team Enigma · INNOVATEX ’26 · Problem 1**  
Family Emergency Scams – How the Scam Works (Voice-Cloning Warning) – US Federal Trade Commission

*A familiar voice isn't always a familiar person.*

Screen a message, review the language that raised concern and share a short, approved summary with people who can check the story independently. High-risk claims need two distinct accepted contacts. A denial triggers a conflict. No financial accounts, calls or private messaging apps are accessed.

## Run on Windows

Use PowerShell, Node 24, npm and Python 3.12. The setup also recognizes uv and can provision Python through it. The project here is already set up. Run setup on a new checkout with network access. Stop the app before repeating setup.

```powershell
Set-Location -LiteralPath 'D:\VS code\Hackathons\Enigma-Shield'
.\setup.ps1
.\start.ps1
```

If your shell does not allow unsigned scripts, the equivalent after creating a Python 3.12 venv is `.\.venv\Scripts\python.exe scripts/setup.py` and `.\.venv\Scripts\python.exe scripts/start.py`. Use the Python executable directly with `-m venv .venv` or `uv venv --python 3.12 --seed .venv` for first setup.

## Run on Linux

Use a non-root user with Node 24, npm and Python 3.12 including venv or uv. Local binaries target x64. Other platforms can supply an existing PostgreSQL URL or use [Compose](docs/DEPLOYMENT.md).

```sh
cd Enigma-Shield
bash setup.sh
bash start.sh
```

Open [the app](http://127.0.0.1:5173), [API health](http://127.0.0.1:8000/api/health) or [API docs](http://127.0.0.1:8000/docs). Use a consistent hostname across visits. Ctrl+C stops the two application services. PostgreSQL stays available between runs. Stop the project database separately with `.\.venv\Scripts\python scripts/database.py stop` or `.venv/bin/python scripts/database.py stop`. The scripts do not register system services.

Setup creates an ignored .env with random keys, installs pinned Python dependencies and npm packages, initializes loopback PostgreSQL 17, migrates the schema, trains a CPU classifier, seeds demo relationships and builds the PWA. PostgreSQL and Tesseract run locally without requiring Docker. Rebuild with `npm --prefix frontend run build` after editing the frontend. The source-development server uses `npm --prefix frontend run dev` in place of preview, with the same API proxy. Restart after changing the environment or retraining.

## Try the demo

Use [Try Live Demo](http://127.0.0.1:5173/demo) in three independent profiles. Select **Maya** as the requester, **Ravi** and **Nila** as responders. Direct login accepts `maya@enigma.example`, `ravi@enigma.example`, or `nila@enigma.example`, each with `CircleDemo!26`. Only use invented details. All people who sign into the same demo account see that account's retained records.

Choose **Possible impersonation**, analyze the message and write a short summary. Request verification. Check separately before responding. Try a denial and see the conflict. Create a fresh assessment for a second run. [Three-minute script](docs/DEMO_GUIDE.md)

## Optional local tools

The scripts install a Tesseract WebAssembly runtime with local English trained data. Restore it with `npm ci --prefix scripts` when the private database is stopped. Native Tesseract on PATH takes precedence. On Debian or Ubuntu an optional native install is `sudo apt install tesseract-ocr tesseract-ocr-eng`.

Whisper Tiny is separate from setup. These commands fetch public weights once, with no recording supplied.

```powershell
.\.venv\Scripts\python -m pip install -r backend/requirements-audio.lock
.\.venv\Scripts\python scripts/install_voice.py
```

On Linux substitute `.venv/bin/python`. Restart the server. Without Whisper, type a transcript. No licensed, evaluated synthetic-speech detector is bundled. The app reports **Experimental model unavailable**. There is no installation command or synthetic confidence score for that feature.

## Reproduce the checks

Keep the app running. The backend suite uses a unique temporary PostgreSQL schema. Browser checks add fictional data to the seeded accounts.

```powershell
Set-Location backend
..\.venv\Scripts\python -m pytest -q
..\.venv\Scripts\python -m app.ai.benchmark
Set-Location ..\frontend
npm test
npx playwright install chromium --only-shell
npm run e2e
npm run build
```

Use `../.venv/bin/python` and forward slashes on Linux. The production PWA must be served for offline and sharing tests. Set SHIELD_URL for a different browser origin. The measured data and known issues are in [project status](PROJECT_STATUS.md) and [test report](docs/TEST_REPORT.md).

## Engineering notes

[Architecture](docs/ARCHITECTURE.md) · [Database](docs/DATABASE.md) · [API](docs/API.md) · [Training](docs/AI_MODEL.md) · [Scoring](docs/RISK_SCORING.md) · [Sustainability](docs/SUSTAINABILITY.md) · [Measurements](docs/BENCHMARK_RESULTS.md) · [Security](docs/SECURITY.md) · [Privacy](docs/PRIVACY.md) · [Deployment and phone setup](docs/DEPLOYMENT.md) · [Judges’ questions](docs/JUDGES_QA.md) · [Future work](docs/FUTURE_SCOPE.md)
