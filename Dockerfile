FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package*.json ./
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi
COPY scripts/seed.mjs scripts/seed.mjs
RUN npm run seed
COPY . .
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends gosu && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 NODE_ENV=production TWIGGY_DB=/data/genie.sqlite PORT=3000
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.data ./.data
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build /app/package.json ./package.json
EXPOSE 3000
# The host mounts an empty volume at /data, independent of the immutable catalogue.
CMD ["sh","-ec","mkdir -p /data && chown node:node /data && exec gosu node node_modules/.bin/next start -H 0.0.0.0 -p \"$PORT\""]
