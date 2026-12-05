# Demirci: tek Node süreci (oyun + /api + /ws), Coolify bu dosyayla kurar.
# Tek gizli değişken: TREASURY_KEY. İsteğe bağlı: RPC_URLS, FUND_AMOUNT, FUND_LIMIT, ROOM_KEY, PORT (3000).

# ---- derleme ----
FROM node:22-slim AS build
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
COPY contracts/deployments/monadTestnet.json /app/contracts/deployments/monadTestnet.json
# Kontrat adresi derleme anında yükleme kaydından gelir; RPC varsayılanı istemcide Monad testnet.
ARG VITE_RPC_URL=
RUN VITE_CONTRACT_ADDRESS="$(node -p "require('/app/contracts/deployments/monadTestnet.json').address")" \
    VITE_RPC_URL="$VITE_RPC_URL" \
    npm run build

# ---- çalıştırma ----
FROM node:22-slim
ENV NODE_ENV=production PORT=3000
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY web/server.mjs ./
COPY web/api ./api
COPY --from=build /app/web/dist ./dist
COPY contracts/deployments/monadTestnet.json /app/contracts/deployments/monadTestnet.json
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.mjs"]
