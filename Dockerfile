# syntax=docker/dockerfile:1

# Stage 1: Build Vue 3 + Tailwind/DaisyUI frontend assets
FROM node:22-alpine AS frontend-builder
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# Stage 2: Build Go PocketBase server (always pulling latest PocketBase by default)
FROM golang:1.23-alpine AS go-builder
ARG POCKETBASE_VERSION=latest
WORKDIR /src
RUN apk add --no-cache git ca-certificates
COPY go.mod ./
COPY main.go ./
COPY internal ./internal
RUN go get github.com/pocketbase/pocketbase@${POCKETBASE_VERSION} && go mod tidy
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /out/pocketbase .

# Stage 3: Minimal runtime image
FROM alpine:3.25
RUN apk add --no-cache ca-certificates tzdata
WORKDIR /app

COPY --from=go-builder /out/pocketbase /app/pocketbase
COPY --from=frontend-builder /src/pb_public /app/pb_public
COPY pb_hooks /app/pb_hooks
COPY pb_migrations /app/pb_migrations

VOLUME ["/pb_data"]
EXPOSE 8090

ENTRYPOINT ["/app/pocketbase"]
CMD ["serve", "--http=0.0.0.0:8090", "--dir=/pb_data", "--hooksDir=/app/pb_hooks", "--migrationsDir=/app/pb_migrations", "--publicDir=/app/pb_public"]
