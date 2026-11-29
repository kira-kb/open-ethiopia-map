# Multi-stage production build for Open Ethiopia Map Web Showcase & Playground
FROM node:20-bookworm-slim AS builder

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . ./

# Empty means same-origin. Set explicitly only for a split-host deployment.
ARG NEXT_PUBLIC_MAP_API_URL=
ENV NEXT_PUBLIC_MAP_API_URL=${NEXT_PUBLIC_MAP_API_URL}

# Only an origin-restricted public key may be inlined into the browser bundle.
ARG NEXT_PUBLIC_MAP_PUBLIC_API_KEY=
RUN case "${NEXT_PUBLIC_MAP_PUBLIC_API_KEY}" in \
      ""|pk_live_*) ;; \
      *) echo "NEXT_PUBLIC_MAP_PUBLIC_API_KEY must be a pk_live_ public key" >&2; exit 1 ;; \
    esac
ENV NEXT_PUBLIC_MAP_PUBLIC_API_KEY=${NEXT_PUBLIC_MAP_PUBLIC_API_KEY}

RUN npm run build

FROM node:20-bookworm-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public

EXPOSE 3000

CMD ["npm", "start"]
