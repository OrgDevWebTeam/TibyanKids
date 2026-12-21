# Translation service image for laptops (MOCK_MODE=true): no model, and none of its packages.
# Build from services/translate/: docker build -t tibyan-translate .
FROM python:3.12-slim

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

ENV MOCK_MODE=true
EXPOSE 8200
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8200"]
