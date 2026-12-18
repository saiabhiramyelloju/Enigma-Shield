"""Private loopback-only cluster, using npm-distributed PostgreSQL binaries."""

import os, subprocess, sys, platform
from pathlib import Path
from dotenv import load_dotenv

root = Path(__file__).resolve().parents[1]
env = root / ".env"
from configure import generate

generate()
load_dotenv(env)
if os.getenv("DATABASE_URL"):
    sys.exit()
rt = root / ".runtime"
rt.mkdir(exist_ok=True, mode=0o700)
platform_name = {"Windows": "windows", "Linux": "linux", "Darwin": "darwin"}[
    platform.system()
]
arch = "arm64" if platform.machine().lower() in ("aarch64", "arm64") else "x64"
bin_dir = (
    root / f"scripts/node_modules/@embedded-postgres/{platform_name}-{arch}/native/bin"
)
suffix = ".exe" if os.name == "nt" else ""
db = rt / "postgres"
port = int(os.getenv("PG_PORT", "55436"))
pw = rt / "init.pw"


def run(tool, *args, check=True):
    return subprocess.run(
        [bin_dir / (tool + suffix), "-D", db, *args],
        check=check,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )


if not (db / "PG_VERSION").exists():
    try:
        pw.write_text(os.environ["PG_PASSWORD"], encoding="utf8")
        pw.chmod(0o600)
        run(
            "initdb",
            "--username=enigma",
            "--pwfile=" + str(pw),
            "--auth=scram-sha-256",
            "--encoding=UTF8",
            "--locale=C",
        )
    finally:
        pw.unlink(missing_ok=True)
if "stop" in sys.argv:
    run("pg_ctl", "stop", "-m", "fast")
elif run("pg_ctl", "status", check=False).returncode:
    run(
        "pg_ctl",
        "-l",
        rt / "postgres.log",
        "-o",
        f"-h 127.0.0.1 -p {port} -c shared_buffers=32MB -c max_connections=32",
        "-w",
        "start",
    )
