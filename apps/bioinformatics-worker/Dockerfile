FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY src ./src
ENV PYTHONPATH=/app/src PYTHONUNBUFFERED=1 FILE_STORAGE_DIR=/data/storage
# Unprivileged user with the same numeric id as the API's "node" user (1000), so both can use the shared upload folder.
RUN useradd -m -u 1000 worker && mkdir -p /data/storage && chown -R worker:worker /data
USER worker
CMD ["python", "-m", "pgx_worker"]
