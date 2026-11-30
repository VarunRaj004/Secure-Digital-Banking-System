# Debian-based ("slim"), not Alpine — bcrypt's prebuilt native binary
# is built against glibc; Alpine's musl libc would force it to compile
# from source, which needs a full build toolchain this image doesn't
# otherwise carry.
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY migrations ./migrations

EXPOSE 4000
CMD ["node", "dist/index.js"]
