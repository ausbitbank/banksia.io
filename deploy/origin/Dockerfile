FROM node:24-bookworm-slim

WORKDIR /app

# Docker publishes the port through the container's network namespace, so the
# process must listen on 0.0.0.0 inside the container. The host-side mapping in
# scripts/deploy-metadata.sh still binds it to 127.0.0.1 only.
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8790 \
    APP_ROOT=/var/www/banksia.io

COPY metadata-server.mjs ./metadata-server.mjs

USER node
EXPOSE 8790

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8790/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "metadata-server.mjs"]
