import subprocess, sys, os, time, socket
from pathlib import Path
from dotenv import load_dotenv

root = Path(__file__).resolve().parents[1]
load_dotenv(root / ".env")
api = os.getenv("API_PORT", "8000")
web = os.getenv("WEB_PORT", "5173")
for port in (api, web):
    with socket.socket() as s:
        if s.connect_ex(("127.0.0.1", int(port))) == 0:
            sys.exit(f"Port {port} is already in use. Check for a running app first.")
subprocess.run([sys.executable, "scripts/database.py"], cwd=root, check=True)
procs = []
try:
    procs.append(
        subprocess.Popen(
            [
                sys.executable,
                "-m",
                "uvicorn",
                "app.main:app",
                "--host",
                "127.0.0.1",
                "--port",
                api,
                "--no-access-log",
                "--ws-max-size",
                "65536",
                "--ws-max-queue",
                "8",
            ],
            cwd=root / "backend",
        )
    )
    procs.append(
        subprocess.Popen(
            ["node", "node_modules/vite/bin/vite.js", "preview"], cwd=root / "frontend"
        )
    )
    print(
        f"Enigma Shield http://127.0.0.1:{web}   API http://127.0.0.1:{api}/docs",
        flush=True,
    )
    while all(p.poll() is None for p in procs):
        time.sleep(1)
    sys.exit("A service stopped unexpectedly.")
except KeyboardInterrupt:
    pass
finally:
    for p in procs:
        if p.poll() is None:
            p.terminate()
    for p in procs:
        p.wait(timeout=10)
