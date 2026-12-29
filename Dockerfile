# The SmartPrint server. Everything it calls is inside: LibreOffice with
# Bangla fonts for Word files, and pg_dump for the nightly backup.
FROM node:22-trixie-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci
COPY . .
RUN npm run build

# Kept whole (with the prisma tool) so it can also update the database.
FROM build AS runtime-modules
RUN npm prune --omit=dev

FROM node:22-trixie-slim AS server
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends \
      openssl postgresql-client libreoffice-writer fonts-beng fonts-liberation \
    && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production PORT=5000
COPY --from=runtime-modules /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY scripts ./scripts
COPY prisma ./prisma
RUN mkdir -p uploads backups && chown node:node uploads backups
USER node
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:5000/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/main"]
