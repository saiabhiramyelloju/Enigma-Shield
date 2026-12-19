"""Install only the official pinned AASIST-L weights. No remote Python is executed."""

import hashlib
import sys
import urllib.request
from pathlib import Path

root = Path(__file__).resolve().parents[1] / "backend"
sys.path.insert(0, str(root))
from app.ai.deepfake_detector import REVISION, SHA, WEIGHTS, load_network

URL = f"https://raw.githubusercontent.com/clovaai/aasist/{REVISION}/models/weights/AASIST-L.pth"
if not WEIGHTS.exists() or hashlib.sha256(WEIGHTS.read_bytes()).hexdigest() != SHA:
    with urllib.request.urlopen(URL, timeout=60) as f:
        data = f.read(426429)
    if len(data) != 426428 or hashlib.sha256(data).hexdigest() != SHA:
        sys.exit("Checkpoint verification failed. No model installed.")
    WEIGHTS.parent.mkdir(exist_ok=True, parents=True)
    tmp = WEIGHTS.with_suffix(".part")
    tmp.write_bytes(data)
    tmp.replace(WEIGHTS)
net = load_network()
print("Verified", WEIGHTS.name, WEIGHTS.stat().st_size, "bytes", SHA)
print("Strictly loaded", sum(p.numel() for p in net.parameters()), "parameters on CPU")
