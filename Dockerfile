# The interview config as a production image: Next.js "standalone" server, Node 24 (.nvmrc).
#
#   docker build -t interviewconfig .                          # served under /kfi (iplvr.it.ntnu.no)
#   docker build --build-arg NEXT_PUBLIC_BASE_PATH= -t ic .    # served at the root
#
# The base path is fixed when the image is built: Next writes it into the pages and scripts.
# Everything else (database, Keycloak, RAGdoll, secrets) is set when the container starts;
# see docs/deployment.md.

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# mongodb-memory-server (tests only) would otherwise download a MongoDB binary.
ENV MONGOMS_DISABLE_POSTINSTALL=1
RUN npm ci --no-audit --no-fund

FROM node:24-alpine AS build
WORKDIR /app
ARG NEXT_PUBLIC_BASE_PATH=/kfi
ENV NEXT_PUBLIC_BASE_PATH=$NEXT_PUBLIC_BASE_PATH \
    NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:24-alpine AS run
WORKDIR /app
ARG NEXT_PUBLIC_BASE_PATH=/kfi
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    NEXT_PUBLIC_BASE_PATH=$NEXT_PUBLIC_BASE_PATH \
    HOSTNAME=0.0.0.0 \
    PORT=3000
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 --ingroup nodejs nextjs
COPY --from=build --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=build --chown=nextjs:nodejs /app/public ./public
# Read at runtime (src/server/observerPrompt.ts).
COPY --from=build --chown=nextjs:nodejs /app/prompts ./prompts
USER nextjs
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:3000'+(process.env.NEXT_PUBLIC_BASE_PATH||'')+'/login').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server.js"]
