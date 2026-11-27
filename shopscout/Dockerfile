# ShopScout for hosting (Render, Railway, Fly.io, a VPS...).
# The Playwright image already contains Chromium and everything it needs for the background browser.
FROM mcr.microsoft.com/playwright:v1.49.1-jammy

WORKDIR /app
ENV NODE_ENV=production \
    PORT=8797 \
    SHOPSCOUT_BROWSER=chromium \
    SHOPSCOUT_DATA=/data \
    TRUST_PROXY=1

COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .

# Settings, accounts, logs and imported feeds live here: mount a persistent disk at /data.
RUN mkdir -p /data && chown -R pwuser:pwuser /data /app
VOLUME ["/data"]
EXPOSE 8797
HEALTHCHECK --interval=60s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8797)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
USER pwuser
CMD ["node", "server.js"]
