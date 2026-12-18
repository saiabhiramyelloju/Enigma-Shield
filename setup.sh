#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
command -v node >/dev/null
if [ ! -x .venv/bin/python ]; then
  if command -v uv >/dev/null; then uv venv --python 3.12 --seed .venv
  else python3.12 -m venv .venv; fi
fi
.venv/bin/python scripts/setup.py
