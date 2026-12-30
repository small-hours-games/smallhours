# The website. Build it from the repo's top folder: docker build -f web/Dockerfile .
FROM node:22-alpine AS pack
WORKDIR /repo
COPY public ./public
COPY web ./web
RUN node web/pack.mjs /shared

FROM node:22-alpine
WORKDIR /app
COPY web/package*.json ./web/
RUN npm ci --omit=dev --prefix web && echo '{"type":"module"}' > package.json
COPY src/version.js src/dev-look.js ./src/
COPY --from=pack /shared ./public
COPY web ./web
RUN date -u +%Y-%m-%dT%H:%M:%SZ > web/.build-time
ARG GIT_SHA=
ENV GIT_SHA=$GIT_SHA NODE_ENV=production
EXPOSE 3000
USER node
CMD ["node", "web/server.js"]
