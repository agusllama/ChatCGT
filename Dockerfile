# ------------------------------------------------------------------------------
# Stage 1: Build client (Vite + React) and server (TypeScript)
# node:22-bookworm-slim es multi-arch nativo (linux/arm64 y linux/amd64)
# ------------------------------------------------------------------------------
FROM node:22-bookworm-slim AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json tsconfig.client.json tsconfig.server.json vite.config.ts tailwind.config.cjs postcss.config.cjs ./
COPY client ./client
COPY server ./server

RUN npm run build

# ------------------------------------------------------------------------------
# Stage 2: Production runtime (mínimo peso, sin devDependencies, usuario no-root)
# ------------------------------------------------------------------------------
FROM node:22-bookworm-slim AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY prompts ./prompts

RUN chown -R node:node /app
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "dist/server/index.js"]
