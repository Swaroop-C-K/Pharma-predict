# Build context: repository root (docker compose sets this). Runs the TypeScript sources with tsx.
FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace apps/api --ignore-scripts && npm rebuild argon2 --workspace apps/api
COPY apps/api apps/api
COPY database/reference/cpic/json database/reference/cpic/json
WORKDIR /app/apps/api
RUN npx prisma generate
# Private upload folder shared with the worker (same numeric user id on both sides).
RUN mkdir -p /data/storage && chown -R node:node /data /app
USER node
ENV NODE_ENV=production PORT=4000 FILE_STORAGE_DIR=/data/storage
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=3s --retries=5 CMD node -e "fetch('http://127.0.0.1:4000/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npx", "tsx", "src/main.ts"]
