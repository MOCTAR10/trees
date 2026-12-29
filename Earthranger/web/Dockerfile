# Build context: src/das-web-react (patched), plus this folder as "ours". See docker-compose.yml.
FROM node:24-alpine AS build
WORKDIR /app
ENV YARN_ENABLE_TELEMETRY=0
COPY package.json yarn.lock .yarnrc.yml ./
COPY .yarn ./.yarn
RUN node .yarn/releases/yarn-4.12.0.cjs install --immutable
COPY . .
# Shown in the main menu
RUN sed -i "s/also_generated_by_build/$(date +%Y%m%d)/; s/generated_by_build/gabon/" package.json
RUN node .yarn/releases/yarn-4.12.0.cjs build

FROM nginx:1.29-alpine
ENV WEB_PORT=80 \
    WEB_ROOT=/usr/share/nginx/html \
    API_UPSTREAM=api:8000 \
    REALTIME_UPSTREAM=realtime:8000 \
    NGINX_ENVSUBST_FILTER="^(WEB_PORT|WEB_ROOT|API_UPSTREAM|REALTIME_UPSTREAM)$"
RUN rm -r /usr/share/nginx/html /etc/nginx/conf.d/default.conf
COPY --from=ours nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/build /usr/share/nginx/html
