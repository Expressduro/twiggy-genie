FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
RUN apt-get update && apt-get install -y --no-install-recommends espeak-ng && rm -rf /var/lib/apt/lists/*
COPY data/ ./data/
COPY public/ ./public/
COPY voice.ts language.ts diagnostics.ts server.ts preferences.ts providers.ts agent.ts commerce.ts db.ts mcp.ts seed.ts schema.sql ./
USER node
ENV HOST=0.0.0.0 PORT=4180
EXPOSE 4180
HEALTHCHECK --interval=30s --start-period=15s --timeout=10s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4180)+'/live').then(r=>process.exit(r.ok?0:1))"
CMD ["node","--import","tsx","server.ts"]
