# syntax=docker/dockerfile:1
# check=skip=SecretsUsedInArgOrEnv
# The check is skipped because VITE_TURNSTILE_SITE_KEY is Turnstile's public site key, which ships
# in the browser bundle. It matches on the name only. Never pass a real secret to this build.
# Build from the repo root:
#   docker build -f apps/cms-admin/Dockerfile --build-arg VITE_API_BASE_URL=... \
#     --build-arg VITE_TURNSTILE_SITE_KEY=... .
ARG NODE_IMAGE=node:24.24-alpine
ARG NGINX_IMAGE=nginx/nginx-unprivileged:1.30.9-alpine

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /repo

# 1. Keep only @abyss/cms-admin and its workspace dependencies (form-commons).
FROM base AS prune
ARG TURBO_VERSION=2.11.9
COPY . .
RUN pnpm dlx turbo@${TURBO_VERSION} prune @abyss/cms-admin --docker

# 2. Install from the pruned lockfile (cached layer), then build.
#    Turbo builds @abyss/form-commons first (^build).
FROM base AS build
COPY --from=prune /repo/out/json/ .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
COPY --from=prune /repo/out/full/ .
# turbo prune keeps workspace packages only; root config files come separately.
COPY --from=prune /repo/tsconfig.base.json ./
# Baked into the bundle at build time; see apps/cms-admin/.env.example.
ARG VITE_API_BASE_URL
RUN test -n "$VITE_API_BASE_URL" || (echo "VITE_API_BASE_URL build arg is required" >&2; exit 1)
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ARG VITE_TURNSTILE_SITE_KEY
RUN test -n "$VITE_TURNSTILE_SITE_KEY" || (echo "VITE_TURNSTILE_SITE_KEY build arg is required" >&2; exit 1)
ENV VITE_TURNSTILE_SITE_KEY=$VITE_TURNSTILE_SITE_KEY
RUN pnpm turbo run build --filter=@abyss/cms-admin

# 3. Runtime: static files on unprivileged nginx (runs as uid 101, port 8080).
FROM ${NGINX_IMAGE} AS runtime
COPY apps/cms-admin/nginx.conf /etc/nginx/conf.d/default.conf
# Rendered at container start by the entrypoint script below (envsubst).
COPY apps/cms-admin/nginx/security-headers.inc.template /etc/nginx/security/security-headers.inc.template
# CSP connect-src: 15-security-headers.sh derives the API *origin* from the API
# URL the bundle was built with. Set CSP_CONNECT_SRC at run time (space
# separated origins) to override.
COPY --chmod=755 apps/cms-admin/nginx/15-security-headers.sh /docker-entrypoint.d/15-security-headers.sh
# Health routes (ADM-12): 16-health-routes.sh needs the runtime env APP_API_ORIGIN
# (cms-api origin as this container reaches it, required, no build arg or default).
COPY apps/cms-admin/nginx/health-routes.inc.template /etc/nginx/security/health-routes.inc.template
COPY --chmod=755 apps/cms-admin/nginx/16-health-routes.sh /docker-entrypoint.d/16-health-routes.sh
ARG VITE_API_BASE_URL
ENV CSP_API_URL=$VITE_API_BASE_URL
COPY --from=build /repo/apps/cms-admin/dist /usr/share/nginx/html
EXPOSE 8080
