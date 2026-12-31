# The stats service. Build it from the repo's top folder: docker build -f stats/Dockerfile .
FROM node:22-alpine
WORKDIR /app
RUN echo '{"type":"module"}' > package.json
COPY src/version.js ./src/
COPY src/stats/record.js ./src/stats/
COPY stats ./stats
# A new volume takes over the owner of this folder
RUN date -u +%Y-%m-%dT%H:%M:%SZ > stats/.build-time && mkdir -p stats/data && chown node:node stats/data
ARG GIT_SHA=
ENV GIT_SHA=$GIT_SHA NODE_ENV=production PORT=3000
VOLUME /app/stats/data
EXPOSE 3000
USER node
CMD ["node", "stats/server.js"]
