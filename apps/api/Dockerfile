# syntax=docker/dockerfile:1
# Build from the repository root:
#   docker build -f apps/api/Dockerfile -t tibyan-api .

FROM node:22-slim AS build
ENV HUSKY=0
RUN npm install -g pnpm@9.15.0
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
# The shared contract (the AI result zod schema) is compiled TypeScript: build it first.
RUN pnpm --filter @tibyan/contracts build
# Standalone folder with production dependencies only.
RUN pnpm --filter @tibyan/api deploy --prod /out

FROM node:22-slim AS runtime
# ffmpeg turns AVI and MKV planet videos into MP4 (src/shared/storage/videoConverter.js)
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production HOST=0.0.0.0 PORT=5000 FFMPEG_PATH=/usr/bin/ffmpeg
WORKDIR /app
COPY --from=build --chown=node:node /out ./
# Never run as root.
USER node
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5000)+'/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "src/server.js"]