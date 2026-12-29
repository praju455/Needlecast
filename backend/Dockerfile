FROM python:3.13-slim
ARG SOURCE_REVISION=unrecorded
LABEL org.opencontainers.image.revision=$SOURCE_REVISION
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=/app/ml/src
COPY ml/requirements/base.txt ml/requirements/base.txt
COPY backend/requirements.txt backend/requirements.txt
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/* \
    && pip install --no-cache-dir -r ml/requirements/base.txt -r backend/requirements.txt \
    && useradd --create-home --uid 10001 needlecast
COPY VERSION ./
COPY ml/src ml/src
COPY backend/app backend/app
COPY ml/artifacts/ieee ml/artifacts/ieee
COPY ml/artifacts/ulb ml/artifacts/ulb
COPY backend/alembic.ini backend/alembic.ini
COPY backend/migrations backend/migrations
USER needlecast
EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=3s --retries=4 CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=2)"]
CMD ["python", "-m", "uvicorn", "backend.app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
