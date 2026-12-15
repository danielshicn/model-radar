FROM node:24.24.0-bookworm AS integration
WORKDIR /app
ENV CI=1 PLAYWRIGHT_BROWSERS_PATH=/ms-playwright PYTHON=/usr/bin/python3
RUN npm install --global pnpm@10.32.1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm_config_nodedir=/usr/local pnpm install --frozen-lockfile
RUN pnpm exec playwright install --with-deps chromium
COPY tsconfig.json ./
COPY migrations migrations
COPY src src
COPY test test
CMD ["sh", "-c", "pnpm check && pnpm test"]
