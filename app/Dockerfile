FROM node:24.11.0-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm run build:node

FROM node:24.11.0-slim
ENV NODE_ENV=production \
    PORT=8787 \
    QUITANDA_DATA_DIR=/data \
    QUITANDA_ASSETS_DIR=/app/dist \
    QUITANDA_MIGRATIONS_DIR=/app/migrations \
    NODE_OPTIONS=--disable-warning=ExperimentalWarning
WORKDIR /app
COPY --from=build /app/build/server.mjs ./server.mjs
COPY --from=build /app/dist ./dist
COPY --from=build /app/migrations ./migrations
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:8787/api/health').then((r)=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server.mjs"]
