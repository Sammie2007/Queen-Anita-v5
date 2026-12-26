FROM node:24-bookworm-slim
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates gosu && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY --chown=node:node src ./src
COPY --chown=node:node public ./public
COPY --chown=node:node .env.example ./
COPY deploy/entrypoint.sh /usr/local/bin/sammie-entrypoint
RUN chmod 755 /usr/local/bin/sammie-entrypoint && mkdir -p /app/data && chown node:node /app/data && chmod 700 /app/data
USER node
VOLUME ["/app/data"]
ENTRYPOINT ["/usr/local/bin/sammie-entrypoint"]
CMD ["npm","run","cloud"]
