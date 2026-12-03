# The web client: built with Vite, served by nginx, which also proxies /api to the server.
# Build from the repo root: docker compose build.

FROM node:24.23.0-slim AS build
WORKDIR /app
COPY package.json yarn.lock ./
COPY packages/web-client/package.json packages/web-client/
RUN yarn install --frozen-lockfile
COPY packages/web-client/ packages/web-client/
RUN yarn workspace web-client build

FROM nginxinc/nginx-unprivileged:1.28.2-alpine
COPY packages/web-client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/packages/web-client/dist /usr/share/nginx/html
EXPOSE 8080
