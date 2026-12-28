# One image running the API (Node) and the worker (Python) side by side, so both share one persistent disk.
# Render disks attach to a single service. Build context: repository root.
FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates python3 python3-venv tini && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace apps/api --ignore-scripts && npm rebuild argon2 --workspace apps/api
COPY apps/api apps/api
COPY database/reference/cpic/json database/reference/cpic/json
WORKDIR /app/apps/api
RUN npx prisma generate
WORKDIR /app
COPY apps/bioinformatics-worker/requirements.txt worker-requirements.txt
RUN python3 -m venv /opt/venv && /opt/venv/bin/pip install --no-cache-dir -r worker-requirements.txt
COPY apps/bioinformatics-worker/src worker-src
COPY deploy/render/start.sh /app/start.sh
RUN chmod +x /app/start.sh && mkdir -p /data/storage && chown -R node:node /app /data
USER node
ENV NODE_ENV=production PORT=4000 FILE_STORAGE_DIR=/data/storage PYTHONPATH=/app/worker-src PYTHONUNBUFFERED=1
EXPOSE 4000
ENTRYPOINT ["tini", "--"]
CMD ["/app/start.sh"]
