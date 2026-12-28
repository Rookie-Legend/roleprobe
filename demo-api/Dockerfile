FROM node:24-slim
WORKDIR /demo-api
# No install or build step: there are no dependencies, and Node 24 runs TypeScript directly.
COPY . .
USER node
EXPOSE 4000
CMD ["node", "server.ts"]
