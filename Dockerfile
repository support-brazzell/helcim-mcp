# helcim-mcp — MCP server (read-only)
#
# Build: docker build -t helcim-mcp .
# Run:   docker run --rm -e HELCIM_API_TOKEN=... helcim-mcp

FROM node:22-alpine AS build
WORKDIR /app

# pnpm
RUN corepack enable

# Copy manifests first for layer caching
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .npmrc ./
COPY packages/core/package.json packages/core/
COPY packages/mcp/package.json packages/mcp/
COPY packages/webhooks/package.json packages/webhooks/
COPY packages/fixtures/package.json packages/fixtures/

RUN pnpm install --frozen-lockfile
RUN pnpm rebuild esbuild

# Copy source and build
COPY tsconfig.base.json ./
COPY packages/core/src packages/core/src
COPY packages/mcp/src packages/mcp/src
COPY packages/webhooks/src packages/webhooks/src
COPY packages/fixtures/src packages/fixtures/src

RUN pnpm -r build

# Runtime image
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/core/dist ./packages/core/dist
COPY --from=build /app/packages/mcp/dist ./packages/mcp/dist
COPY --from=build /app/packages/webhooks/dist ./packages/webhooks/dist
COPY --from=build /app/packages/fixtures/dist ./packages/fixtures/dist

# Read-only by default. The server exposes no write tools.
EXPOSE 0

ENTRYPOINT ["node", "packages/mcp/dist/index.js"]
