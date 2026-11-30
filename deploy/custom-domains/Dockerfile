# Expects server.bundle.mjs from scripts/deploy-custom-domains.sh.
# The bundle contains the shared src/services/customDomains.js module, so the
# image does not need the repository or a package install.
FROM node:24-bookworm-slim

WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    CUSTOM_DOMAIN_HOST=0.0.0.0 \
    CUSTOM_DOMAIN_PORT=8784 \
    CUSTOM_DOMAIN_ASK_PORT=8785 \
    CUSTOM_DOMAIN_DATA=/data/domains.json \
    CUSTOM_DOMAIN_STORE=/data/domains.json

COPY server.bundle.mjs ./server.mjs

RUN if grep -qE "^import .*['\"]\./service\.mjs['\"]" server.mjs; then \
      echo "error: server.bundle.mjs is the unbundled source." >&2; \
      exit 1; \
    fi

# The control plane writes exactly one file under /data. Run with a writable
# volume; the rest of the filesystem is mounted read-only by the deploy script.
USER node
EXPOSE 8784 8785

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8784/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.mjs"]
