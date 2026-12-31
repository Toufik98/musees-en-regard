FROM node:26-alpine AS build
WORKDIR /web
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
RUN npm run build

FROM caddy:2-alpine AS base
# setcap -r : avec cap_drop ALL et no-new-privileges, le binaire ne démarre pas sinon.
RUN apk upgrade --no-cache && setcap -r /usr/bin/caddy
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /web/dist /srv
USER 10001

FROM build AS check
RUN npm run check && npm test

FROM base AS test
# Cette copie oblige à passer par l'étape précédente.
COPY --from=check /web/package.json /tmp/
RUN caddy validate --config /etc/caddy/Caddyfile && test -s /srv/index.html

FROM base
EXPOSE 8080
