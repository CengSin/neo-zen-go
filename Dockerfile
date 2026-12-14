FROM caddy:2-alpine
ARG HOMEPAGE_URL=""
LABEL homepage.group="业务" \
      homepage.name="十三路围棋" \
      homepage.icon="mdi-dots-grid" \
      homepage.href="${HOMEPAGE_URL}" \
      homepage.description="Neo-Zen 道场 · 人机对弈与本地双人"
COPY public /srv
WORKDIR /srv
# Assign one immutable URL namespace to the module graph and its textures.
RUN set -eu; \
    version="$(sha256sum *.css *.js *.jpg *.webp *.ttf *.svg OFL.txt | sha256sum | cut -c1-16)"; \
    mkdir -p "assets/$version"; \
    mv *.css *.js *.jpg *.webp *.ttf *.svg OFL.txt "assets/$version/"; \
    sed -i "s|<head>|<head><base href=\"/assets/$version/\">|" index.html
COPY Caddyfile /etc/caddy/Caddyfile
EXPOSE 8080
