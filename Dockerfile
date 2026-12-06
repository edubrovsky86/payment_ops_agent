# One image for every process: the web server (default command), the case processor and the migration job.
# Build: docker build -t payment-ops-agent .   See docs/deploy-kubernetes.md.

FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
# `prepare` installs Husky hooks, which need git; the image has neither.
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build && npm prune --omit=dev --ignore-scripts

FROM node:24-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
# tsx runs the TypeScript sources at runtime, so the image ships them next to the built UI.
COPY --from=build --chown=node:node /app/package.json /app/tsconfig.json /app/next.config.ts ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build --chown=node:node /app/src ./src
COPY --from=build --chown=node:node /app/contract ./contract
COPY --from=build --chown=node:node /app/db ./db
COPY --from=build --chown=node:node /app/scenarios ./scenarios
USER node
EXPOSE 3000
# One node process with tsx as a loader (not npm, not the tsx CLI's child process), so SIGTERM reaches it directly
# and its graceful shutdown runs.
CMD ["node", "--import", "tsx", "src/server/server-main.ts"]
