# Voice service image for laptops (MOCK_MODE=true). Build from services/voice/: docker build -t tibyan-voice .
# It installs the model packages too, because app/speech.py imports them at the top; no model is loaded.
FROM python:3.12-slim

WORKDIR /app

COPY requirements.txt requirements-gpu.txt requirements-chatterbox.txt ./
RUN pip install --no-cache-dir -r requirements.txt -r requirements-gpu.txt \
    && pip install --no-cache-dir --no-deps -r requirements-chatterbox.txt

COPY app ./app

ENV MOCK_MODE=true
EXPOSE 8100
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8100"]
