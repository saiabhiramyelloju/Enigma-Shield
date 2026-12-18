FROM python:3.12-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-eng libgomp1 && rm -rf /var/lib/apt/lists/*
COPY backend/requirements.lock .
RUN pip install --no-cache-dir -r requirements.lock && useradd -m shield
COPY --chown=shield:shield backend /app
RUN chown shield:shield /app
USER shield
CMD ["sh","-c","python -m alembic upgrade head && python -m app.ai.train && python seed.py && exec python -m uvicorn app.main:app --host 0.0.0.0 --no-access-log"]
