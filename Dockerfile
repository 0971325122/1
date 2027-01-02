# PIXEL ARENA V0.2 - 正式環境映像檔
# 玩家資料庫是 SQLite 檔案，放在 /app/data。要讓資料在重建容器後還在，執行時請把這個目錄掛成 volume：
#   docker run -d -p 3000:3000 -v pixel-arena-data:/app/data pixel-arena
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server ./server
COPY shared ./shared
COPY public ./public
COPY tools ./tools
RUN node tools/build-web.js
RUN mkdir -p /app/data && chown node:node /app/data
VOLUME ["/app/data"]
USER node
ENV PORT=3000 HOST=0.0.0.0
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -qO- http://127.0.0.1:${PORT}/healthz || exit 1
CMD ["node", "server/index.js"]
