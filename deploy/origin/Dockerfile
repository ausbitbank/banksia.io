# Expects the single-file bundle produced by scripts/deploy-metadata.sh
# (`bun build deploy/origin/metadata-server.mjs --target=node --format=esm`).
# A direct `docker build deploy/origin` copies the unbundled source, which
# imports ./metadata-core.mjs and crashes at runtime with ERR_MODULE_NOT_FOUND.
# The build check after COPY turns that into a clear build-time failure.
FROM node:24-bookworm-slim

WORKDIR /app

# Docker publishes the port through the container's network namespace, so the
# process must listen on 0.0.0.0 inside the container. The host-side mapping in
# scripts/deploy-metadata.sh still binds it to 127.0.0.1 only.
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8790 \
    APP_ROOT=/var/www/banksia.io \
    CUSTOM_DOMAIN_STORE=/var/lib/banksia-custom-domains/domains.json \
    CUSTOM_DOMAIN_GRACE_HOURS=24 \
    CUSTOM_DOMAIN_CUTOFF_DAYS=7 \
    CUSTOM_DOMAIN_RETAIN_DAYS=30 \
    CACHE_MAX_BYTES=33554432

COPY metadata-server.mjs ./metadata-server.mjs

# The image copies only metadata-server.mjs, so it must be the bundle. Reject
# the unbundled source (which imports ./metadata-core.mjs) here rather than
# letting the container fail at startup.
RUN if grep -qE "^import .*['\"]\./metadata-core\.mjs['\"]" metadata-server.mjs; then \
      echo "error: metadata-server.mjs is the unbundled source (imports ./metadata-core.mjs)." >&2; \
      echo "       Build the bundle with scripts/deploy-metadata.sh instead of a direct docker build." >&2; \
      exit 1; \
    fi

USER node
EXPOSE 8790

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8790/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "metadata-server.mjs"]
