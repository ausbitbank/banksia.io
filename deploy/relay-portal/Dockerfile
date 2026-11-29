# syntax=docker/dockerfile:1.7
FROM node:24-bookworm-slim

RUN groupadd --system --gid 10001 portal \
 && useradd --system --uid 10001 --gid portal --home-dir /app --shell /usr/sbin/nologin portal

WORKDIR /app
COPY --chown=10001:10001 lib.mjs server.mjs worker.mjs issue-token.mjs ./
COPY --chown=10001:10001 public ./public

USER 10001:10001
ENV NODE_ENV=production \
    PORTAL_PORT=8792 \
    PORTAL_HOST=0.0.0.0
EXPOSE 8792

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8792/api/health').then(r=>r.json()).then(b=>process.exit(b.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.mjs"]
