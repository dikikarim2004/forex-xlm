FROM node:22-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY server.mjs reflector-price.mjs ./

ENV PORT=8787
EXPOSE 8787

USER node
CMD ["node", "server.mjs"]
