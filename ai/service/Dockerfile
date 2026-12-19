# SmartStock AI service. Build from this folder:  docker build -t smartstock-ai .
# The .onnx files in ./models are copied in at build time (they are not in Git).
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY app.py .
COPY vision ./vision
COPY forecast ./forecast
COPY models ./models
ENV MAX_CONCURRENT=1
# Cloud Run / Render give the port in $PORT
CMD ["sh", "-c", "exec python -m uvicorn app:app --host 0.0.0.0 --port ${PORT:-8080}"]
