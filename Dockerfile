# syntax=docker/dockerfile:1
# Monorepo image for the web app (ADR-0012). The NestJS API has its own target (added in migration step 2).
FROM node:22-alpine AS base
WORKDIR /app
RUN apk add --no-cache libc6-compat
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS dependencies
COPY package.json package-lock.json .npmrc tsconfig.base.json ./
COPY packages/db/package.json packages/db/
COPY packages/domain/package.json packages/domain/
COPY apps/web/package.json apps/web/
RUN npm ci

FROM dependencies AS development
ENV NODE_ENV=development
COPY . .
EXPOSE 3000
CMD ["npm", "run", "dev"]

FROM dependencies AS web-builder
COPY . .
RUN npm run build

FROM base AS web
ENV NODE_ENV=production
# Standalone output is rooted at the monorepo (outputFileTracingRoot) and includes @atlas/* packages.
COPY --from=web-builder --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=web-builder --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=web-builder --chown=node:node /app/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://localhost:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/web/server.js"]

# One-off migration job: docker build --target migrate … && docker run --env DATABASE_URL=… image
FROM dependencies AS migrate
COPY packages/db packages/db
CMD ["npm", "run", "db:migrate"]
