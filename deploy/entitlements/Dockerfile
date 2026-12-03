# Expects server.bundle.mjs from `bun build deploy/entitlements/server.mjs`.
# The bundle contains the shared src/services modules, so the image needs only
# Node and no repository checkout.
FROM node:24-bookworm-slim

WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    ENTITLEMENTS_HOST=0.0.0.0 \
    ENTITLEMENTS_PORT=8786 \
    ENTITLEMENTS_DATA=/data/entitlements.json

COPY server.bundle.mjs ./server.mjs

RUN if grep -qE "^import .*['\"]\./service\.mjs['\"]" server.mjs; then \
      echo "error: server.bundle.mjs is the unbundled source." >&2; \
      exit 1; \
    fi

USER node
EXPOSE 8786

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8786/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.mjs"]
