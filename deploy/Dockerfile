# One image build for the whole product. Build context = repository root:
#   docker build -f deploy/Dockerfile --target api .
#   docker build -f deploy/Dockerfile --target web .

# ── Build everything ──
FROM node:22-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
COPY apps/web apps/web
RUN npm run build -w @pos/shared \
 && npm run build -w @pos/api \
 && npm run build -w @pos/web

# ── One-off migration runner (database owner role) ──
FROM build AS migrate
WORKDIR /src/apps/api
CMD ["npx", "prisma", "migrate", "deploy"]

# ── Production dependencies only ──
FROM build AS prod-deps
RUN npm prune --omit=dev --no-audit --no-fund

# ── API runtime: small, non-root, read-only filesystem at run time ──
FROM node:22-alpine AS api
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3101
WORKDIR /app
COPY --from=prod-deps /src/node_modules ./node_modules
COPY --from=prod-deps /src/packages/shared/package.json ./packages/shared/package.json
COPY --from=prod-deps /src/packages/shared/dist ./packages/shared/dist
COPY --from=prod-deps /src/apps/api/package.json ./apps/api/package.json
COPY --from=prod-deps /src/apps/api/dist ./apps/api/dist
USER node
WORKDIR /app/apps/api
EXPOSE 3101
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:3101/api/system/health || exit 1
CMD ["node", "dist/main.js"]

# ── Web: static files served by Caddy, which also proxies /api ──
FROM caddy:2-alpine AS web
COPY --from=build /src/apps/web/dist /srv/web
COPY deploy/Caddyfile /etc/caddy/Caddyfile
