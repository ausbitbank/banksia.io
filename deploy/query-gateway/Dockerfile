# Expects the single-file bundle produced by scripts/deploy-query-gateway.sh
# (`bun build deploy/query-gateway/server.mjs --target=node --format=esm`).
# A direct `docker build deploy/query-gateway` copies the unbundled source,
# which imports ../../src/services/query/queryStudio.js and crashes at runtime
# with ERR_MODULE_NOT_FOUND. The build check after COPY turns that into a clear
# build-time failure.
FROM node:24-bookworm-slim

WORKDIR /app

# Docker publishes the port through the container's network namespace, so the
# process must listen on 0.0.0.0 inside the container. The host-side mapping in
# scripts/deploy-query-gateway.sh still binds it to 127.0.0.1 only.
ENV NODE_ENV=production \
    QUERY_GATEWAY_HOST=0.0.0.0 \
    QUERY_GATEWAY_PORT=8788

COPY server.mjs ./server.mjs

# The image copies only server.mjs, so it must be the bundle. Reject the
# unbundled source (which imports ../../src/) here rather than letting the
# container fail at startup.
RUN if grep -qE "^import .*['\"]\.\./\.\./src/" server.mjs; then \
      echo "error: server.mjs is the unbundled source (imports ../../src/)." >&2; \
      echo "       Build the bundle with scripts/deploy-query-gateway.sh instead of a direct docker build." >&2; \
      exit 1; \
    fi

USER node
EXPOSE 8788

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8788/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.mjs"]
