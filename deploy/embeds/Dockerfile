# Expects the single-file bundle produced by scripts/deploy-embeds.sh
# (`bun build deploy/embeds/server.mjs --target=node --format=esm`).
# A direct `docker build deploy/embeds` copies the unbundled source, which
# imports ../../src/services/hive/hiveNames.js and crashes at runtime with
# ERR_MODULE_NOT_FOUND. The build check after COPY turns that into a clear
# build-time failure.
FROM node:24-bookworm-slim

WORKDIR /app

# Docker publishes the port through the container's network namespace, so the
# process must listen on 0.0.0.0 inside the container. The host-side mapping in
# scripts/deploy-embeds.sh still binds it to 127.0.0.1 only.
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8793 \
    ORIGIN=https://api.hive.blog \
    PUBLIC_ORIGIN=https://banksia.io \
    EMBED_TIMEOUT_MS=8000

COPY server.mjs ./server.mjs

# The image copies only server.mjs, so it must be the bundle. Reject the
# unbundled source (which imports ../../src/services/hive/hiveNames.js) here
# rather than letting the container fail at startup.
RUN if grep -qE "^import .*['\"]\.\./\.\./src/" server.mjs; then \
      echo "error: server.mjs is the unbundled source (imports ../../src/)." >&2; \
      echo "       Build the bundle with scripts/deploy-embeds.sh instead of a direct docker build." >&2; \
      exit 1; \
    fi

USER node
EXPOSE 8793

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8793/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.mjs"]
