# The local service: core, labeller, categorizer and server. Build from the repo root:
#   docker compose build   (or docker build -f packages/server/Dockerfile .)
# Config, data and models are mounted at run time (docker-compose.yml); none of them is in the image.

FROM node:24.23.0-slim AS manifests
WORKDIR /app
COPY package.json yarn.lock tsconfig.base.json ./
COPY packages/js-bank-statement-core/package.json packages/js-bank-statement-core/
COPY packages/js-bank-statement-labeller/package.json packages/js-bank-statement-labeller/
COPY packages/js-bank-statement-categorizer/package.json packages/js-bank-statement-categorizer/
COPY packages/server/package.json packages/server/

FROM manifests AS build
RUN yarn install --frozen-lockfile
COPY packages/js-bank-statement-core/ packages/js-bank-statement-core/
COPY packages/js-bank-statement-labeller/ packages/js-bank-statement-labeller/
COPY packages/js-bank-statement-categorizer/ packages/js-bank-statement-categorizer/
COPY packages/server/ packages/server/
RUN yarn workspace js-bank-statement-core build \
  && yarn workspace js-bank-statement-labeller build \
  && yarn workspace js-bank-statement-categorizer build \
  && yarn workspace server build
# The sentence embedder, so the container does not download it on first use.
RUN node packages/js-bank-statement-categorizer/scripts/download-model.js

FROM manifests AS production-deps
RUN yarn install --frozen-lockfile --production && yarn cache clean

FROM node:24.23.0-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3001 \
    CONFIG_DIR=/config \
    DATA_DIR=/data \
    MODELS_DIR=/models \
    TRANSFORMERS_CACHE=/app/.cache
COPY --from=production-deps /app/node_modules ./node_modules
COPY --from=production-deps /app/packages ./packages
COPY --from=build /app/packages/js-bank-statement-core/dist packages/js-bank-statement-core/dist
COPY --from=build /app/packages/js-bank-statement-labeller/dist packages/js-bank-statement-labeller/dist
COPY --from=build /app/packages/js-bank-statement-categorizer/dist packages/js-bank-statement-categorizer/dist
COPY --from=build /app/packages/server/dist packages/server/dist
# The checked-in models, used when MODELS_DIR is not mounted.
COPY --from=build /app/packages/js-bank-statement-categorizer/models /models
COPY --from=build /app/.cache ./.cache
USER node
EXPOSE 3001
CMD ["node", "packages/server/dist/index.js"]
