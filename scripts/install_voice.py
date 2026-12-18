from pathlib import Path
from faster_whisper.utils import download_model

download_model(
    "tiny", output_dir=str(Path(__file__).resolve().parents[1] / "backend/models/tiny")
)
