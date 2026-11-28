# dist/ is the same on every platform, so a multi-arch build runs this stage
# once, natively, instead of under emulation.
FROM --platform=$BUILDPLATFORM docker.io/library/node:22 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# Runs as the unprivileged nginx user (uid 101) and listens on 8080. Everything
# it writes is under /tmp (pid file, proxy buffers, the rendered config), so it
# works with a read-only root filesystem and a tmpfs on /tmp; see the README.
FROM docker.io/nginxinc/nginx-unprivileged:1.29-alpine
# The rendered config goes to /tmp/conf.d (created by 19-ehrbase-env.envsh),
# which nginx.conf includes through this link.
USER root
RUN rm -rf /etc/nginx/conf.d && ln -s /tmp/conf.d /etc/nginx/conf.d
USER 101
ENV NGINX_ENVSUBST_OUTPUT_DIR=/tmp/conf.d
# Rendered by the nginx image's entrypoint (envsubst) into /tmp/conf.d.
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
# Runs before the template is rendered; see the script.
COPY --chmod=755 nginx/19-ehrbase-env.envsh /docker-entrypoint.d/
COPY --from=build /app/dist /usr/share/nginx/html
# EHRbase base URL as seen from inside the container (scheme, host and port;
# the app expects EHRbase's default /ehrbase context path).
ENV EHRBASE_URL=http://host.containers.internal:8081
EXPOSE 8080
