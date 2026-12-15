FROM node:24.24.0-bookworm AS tooling
WORKDIR /app
ENV CI=1 PYTHON=/usr/bin/python3
RUN npm install --global pnpm@10.32.1

FROM tooling AS manifests
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/package.json

FROM manifests AS dependencies
RUN npm_config_nodedir=/usr/local pnpm install --frozen-lockfile

FROM manifests AS worker-packages
RUN npm_config_nodedir=/usr/local pnpm --filter model-radar install --frozen-lockfile

FROM tooling AS chromium
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN pnpm dlx playwright@1.66.0 install --with-deps chromium

FROM chromium AS worker-dependencies
COPY --from=worker-packages /app /app

FROM worker-dependencies AS worker
COPY migrations migrations
COPY src src
COPY ops/radar-lock.sh /usr/local/bin/radar-lock
ENV RADAR_DATA_DIR=/var/lib/radar RADAR_PROFILE_DIR=/var/lib/radar-profiles
ENTRYPOINT ["radar-lock", "node", "--import", "tsx", "src/cli.ts"]

FROM worker AS login
RUN apt-get update && apt-get install -y --no-install-recommends novnc websockify x11vnc xauth openbox && rm -rf /var/lib/apt/lists/*
COPY ops/login-container.sh /usr/local/bin/radar-login
ENTRYPOINT ["radar-lock", "radar-login"]

FROM worker-dependencies AS integration
COPY tsconfig.json ./
COPY migrations migrations
COPY src src
COPY test test
COPY ops ops
CMD ["sh", "-c", "pnpm check && pnpm test"]

FROM dependencies AS web-build
ENV NEXT_TELEMETRY_DISABLED=1
COPY src src
COPY tsconfig.json ./
COPY apps/web apps/web
RUN pnpm --filter @model-radar/web build

FROM node:24.24.0-bookworm-slim AS web
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000 RADAR_DATA_DIR=/var/lib/radar
COPY --from=web-build /app/apps/web/.next/standalone ./
COPY --from=web-build /app/apps/web/.next/static apps/web/.next/static
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
