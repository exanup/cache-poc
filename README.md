# cache-poc

Tiny monorepo POC for cache semantics with:

- Frontend: Vite + React + TypeScript
- Backend: Go + Fiber + GORM + SQLite

## Structure

```
cache-poc/
  apps/
    frontend/
  services/
    backend/
```

## Requirements

- Node 20+
- pnpm 9+
- Go 1.22+

## Install

From repo root:

```bash
pnpm install
```

## Run

Backend (http://localhost:8080):

```bash
pnpm run dev:backend
```

Frontend (http://localhost:5173):

```bash
pnpm run dev:frontend
```

## Build

```bash
pnpm run build
```

## API endpoints

- `GET /v1/attachments`
- `POST /v1/attachments`
- `GET /v1/reports`

Both GET endpoints include `ETag` and `Cache-Control`, and support `If-None-Match` with `304 Not Modified`.
