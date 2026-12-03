# Expects server.bundle.mjs from `bun build deploy/analytics/server.mjs`.
# The bundle contains the shared src/services modules, so the image needs only
# Node and no repository checkout.
FROM node:24-bookworm-slim

WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    ANALYTICS_HOST=0.0.0.0 \
    ANALYTICS_PORT=8787 \
    ANALYTICS_DATA=/data/analytics.sqlite

COPY server.bundle.mjs ./server.mjs

RUN if grep -qE "^import .*['\"]\./service\.mjs['\"]" server.mjs; then \
      echo "error: server.bundle.mjs is the unbundled source." >&2; \
      exit 1; \
    fi

USER node
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8787/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.mjs"]
