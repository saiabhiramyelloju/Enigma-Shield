import sys, subprocess, os
from pathlib import Path

root = Path(__file__).resolve().parents[1]
python = sys.executable
npm = "npm.cmd" if os.name == "nt" else "npm"
if sys.version_info[:2] not in [(3, 11), (3, 12)]:
    sys.exit("Use Python 3.12 or 3.11.")
version = subprocess.check_output(["node", "-p", "process.versions.node"], text=True)
if tuple(map(int, version.strip().split("."))) < (22, 12, 0):
    sys.exit("Use Node 22.12+ or 24.")


def run(*args, cwd=root):
    subprocess.run(args, cwd=cwd, check=True)


run(
    python,
    "-m",
    "pip",
    "install",
    "-r",
    "backend/requirements-dev.lock",
    "--disable-pip-version-check",
)
for folder in ["scripts", "frontend"]:
    mode = "install" if (root / folder / "node_modules").exists() else "ci"
    run(npm, mode, "--no-fund", "--no-audit", cwd=root / folder)
run(python, "scripts/database.py")
for args in [["-m", "alembic", "upgrade", "head"], ["-m", "app.ai.train"], ["seed.py"]]:
    run(python, *args, cwd=root / "backend")
run(npm, "run", "build", cwd=root / "frontend")
print("Ready. See README.md for the optional AASIST-L, Whisper Tiny and Chromium installations.")
