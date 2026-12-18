import secrets
from pathlib import Path


def generate():
    root = Path(__file__).resolve().parents[1]
    env = root / ".env"
    if env.exists():
        return
    with env.open("x", encoding="utf8") as f:
        f.write(
            (root / ".env.example").read_text()
            + "\nPG_PASSWORD="
            + secrets.token_hex(24)
            + "\nAPP_SECRET="
            + secrets.token_hex(32)
            + "\n"
        )
    env.chmod(0o600)


if __name__ == "__main__":
    generate()
