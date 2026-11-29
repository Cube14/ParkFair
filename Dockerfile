FROM node:24-bookworm-slim AS web
WORKDIR /build/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
COPY mobile/src/parkingCompatibility.js /build/mobile/src/parkingCompatibility.js
COPY mobile/src/data/parkingStudy.json /build/mobile/src/data/parkingStudy.json
RUN PARKFAIR_PILOT_WEB=1 VITE_API_BASE_URL=/api npm run build

FROM node:24-bookworm-slim
ENV NODE_ENV=production PORT=10000 PARKFAIR_WEB_ROOT=/app/web
WORKDIR /app
RUN chown node:node /app
COPY --chown=node:node backend/package*.json ./
USER node
RUN npm ci --omit=dev
COPY --chown=node:node backend/src/ ./src/
COPY --chown=node:node backend/scripts/pilot-database.js ./scripts/
COPY --from=web --chown=node:node /build/frontend/dist/ ./web/
EXPOSE 10000
HEALTHCHECK --interval=30s --timeout=4s --start-period=15s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||10000)+'/api/health/ready').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["npm", "start"]
