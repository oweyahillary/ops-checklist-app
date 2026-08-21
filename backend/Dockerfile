# Backend container for cloud hosts (Railway / Render / Fly.io / any Docker host).
# The app reads config from env vars: DATABASE_URL (managed Postgres) + JWT_SECRET,
# and listens on $PORT (defaults to 4000).
FROM node:20-slim

WORKDIR /app

# Install deps first for better layer caching. bcrypt has glibc prebuilt
# binaries, so node:20-slim (debian) needs no extra build tools.
COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY scripts ./scripts

ENV NODE_ENV=production
EXPOSE 4000

CMD ["node", "src/app.js"]
