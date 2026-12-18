import sys, json
from faster_whisper import WhisperModel
from ctranslate2 import get_supported_compute_types

compute = "int8" if "int8" in get_supported_compute_types("cpu") else "float32"
model = WhisperModel(
    sys.argv[2],
    device="cpu",
    compute_type=compute,
    local_files_only=True,
    cpu_threads=3,
)
parts, _ = model.transcribe(sys.argv[1], beam_size=1, vad_filter=True)
print(json.dumps(" ".join(part.text.strip() for part in parts)))
