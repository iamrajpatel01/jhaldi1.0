# NepalMart Backend API

A production-hardened NestJS backend for the NepalMart delivery platform. Features JWT authentication with database-verified RBAC, PostGIS spatial queries, Cloudflare R2 image storage, and a fully automated CI/CD pipeline.

---

## Requirements

| Tool | Minimum Version | Notes |
|------|----------------|-------|
| [Node.js](https://nodejs.org) | 20+ | Use the LTS release |
| [Docker](https://www.docker.com/get-started/) | 24+ | Required for local database |
| [Docker Compose](https://docs.docker.com/compose/) | 2+ | Bundled with Docker Desktop |

> **Windows users:** Docker Desktop on Windows is fully supported. Everything works the same way.

---

## Quickstart (Zero to running in 4 steps)

```bash
# 1. Clone the repository
git clone https://github.com/iamrajpatel01/jhaldi1.0.git
cd jhaldi1.0

# 2. Set up your environment file
cp .env.example .env
# Edit .env and fill in your own JWT_SECRET (see below)

# 3. Install dependencies
npm install

# 4. Start the database, run migrations, and start the dev server
docker compose up -d db         # Starts PostGIS in the background
npx prisma migrate dev          # Creates all tables in the local DB
npm run start:dev               # Starts the API at http://localhost:3000
```

**That's it.** You should see:
```
NepalMart backend running on http://localhost:3000
```

**Swagger API Docs** are live at → `http://localhost:3000/api/docs`

---

## Full Docker Stack (No Node.js required on the host)

If you want to run the **entire stack** (database + API) inside Docker without installing Node.js locally:

```bash
cp .env.example .env

# Build and start everything
docker compose up --build

# To run in the background
docker compose up --build -d

# View logs
docker compose logs -f api

# Stop everything
docker compose down

# Stop AND wipe the database (clean slate)
docker compose down -v
```

The API will be at `http://localhost:3000` and the Swagger docs at `http://localhost:3000/api/docs`.

---

## Environment Variables

Copy `.env.example` to `.env` and fill in the values:

```bash
cp .env.example .env
```

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | ✅ | PostgreSQL connection string. For local dev, the default in `.env.example` matches `docker-compose.yml` exactly. |
| `JWT_SECRET` | ✅ | A long, random secret for signing JWTs. Generate one: `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"` |
| `JWT_EXPIRES_IN` | ✅ | Token lifespan (e.g., `7d`, `24h`). |
| `R2_ENDPOINT` | ✅ | Cloudflare R2 endpoint URL from your R2 dashboard. |
| `R2_ACCESS_KEY_ID` | ✅ | R2 API token access key. |
| `R2_SECRET_ACCESS_KEY` | ✅ | R2 API token secret key. |
| `R2_BUCKET_NAME` | ✅ | The name of your R2 bucket (e.g., `nepalmart-assets`). |
| `R2_PUBLIC_CUSTOM_DOMAIN` | ✅ | The public URL / custom domain connected to your R2 bucket. |
| `PORT` | Optional | Defaults to `3000`. |

> **Local development tip:** R2 storage endpoints won't work with mock keys, but the rest of the API (auth, orders, shops, etc.) works perfectly without real R2 credentials.

---

## Project Structure

```
src/
├── auth/           # JWT auth, RBAC guards, roles decorator
├── common/         # Global exception filter (Prisma error translation)
│   └── filters/
├── health/         # GET /health — uptime check endpoint
├── orders/         # Order creation (atomic transactions), status updates
├── prisma/         # Shared Prisma client wrapper
├── riders/         # Rider management, PostGIS-based nearest dispatch
├── shops/
│   └── products/   # Products CRUD with R2 image cleanup on delete
├── storage/        # Cloudflare R2 presigned URL generation
└── users/          # User registration (ADMIN-only)
```

---

## API Reference

### Authentication

All protected routes require a JWT `Bearer` token in the `Authorization` header.

**Login** — `POST /auth/login`
```json
{
  "phone": "9812345678",
  "role": "CUSTOMER"
}
```
Returns an `accessToken`. Pass it in subsequent requests:
```
Authorization: Bearer <accessToken>
```

---

### Route Security Map

| Access Level | Endpoints |
|---|---|
| **Public** | `GET /health`, `POST /auth/login`, `GET /shops/nearby`, `GET /shops/:id`, `GET /shops/:shopId/products`, `GET /shops/:shopId/products/:id` |
| **Any authenticated user** | `GET /auth/me`, `GET /users/:id`, `POST /orders`, `GET /orders/:id`, `GET /orders/customer/:id`, `PATCH /orders/:id/status`, `GET /shops/:id/orders`, `PATCH /riders/:id/location`, `PATCH /riders/:id/status` |
| **ADMIN only** | `POST /users`, `POST /riders`, `PATCH /shops/:id/status` |
| **ADMIN + SHOP\_OWNER** | `POST /shops/:shopId/products`, `DELETE /shops/:shopId/products/:id`, `POST /storage/presigned-url` |

---

### Image Upload Flow

Product images bypass the server entirely for zero egress costs:

```
1. Client  →  POST /storage/presigned-url  →  API returns { uploadUrl, publicUrl }
2. Client  →  PUT <uploadUrl>  →  Directly to Cloudflare R2 (API not involved)
3. Client  →  POST /shops/:shopId/products  →  body includes { photoUrl: <publicUrl> }
```

---

## Database

This project uses **PostgreSQL with the PostGIS extension** for geospatial queries.

```bash
# Open the Prisma visual database editor (browser UI at http://localhost:5555)
npx prisma studio

# Create a new migration after editing schema.prisma
npx prisma migrate dev --name your_migration_name

# Apply all pending migrations (used in production/CI)
npx prisma migrate deploy

# Regenerate the Prisma client after schema changes
npx prisma generate
```

---

## Running Tests

```bash
# Unit tests
npm run test

# End-to-end tests (requires a running PostGIS instance)
npm run test:e2e

# Test coverage report
npm run test:cov
```

---

## CI/CD Pipeline

Every push to `main` triggers the GitHub Actions pipeline (`.github/workflows/deploy.yml`):

1. **`build-and-test`** — Spins up a PostGIS container, runs Prisma migrations, runs E2E tests, then builds the Docker image to verify compilation.
2. **`deploy`** — SSHes into the production VPS and restarts the Docker container with the latest image.

**Required GitHub Secrets** (set in `Settings → Secrets and variables → Actions`):

| Secret | Description |
|--------|-------------|
| `SERVER_IP` | Production VPS IP address |
| `SERVER_USER` | SSH username (e.g., `ubuntu`) |
| `SSH_PRIVATE_KEY` | Private SSH key for the VPS |
| `PROD_DATABASE_URL` | Production database connection string (Neon, etc.) |
| `PROD_JWT_SECRET` | Production JWT secret |
| `R2_ENDPOINT` | Cloudflare R2 endpoint |
| `R2_ACCESS_KEY_ID` | R2 access key |
| `R2_SECRET_ACCESS_KEY` | R2 secret key |
| `R2_BUCKET_NAME` | R2 bucket name |
| `R2_PUBLIC_CUSTOM_DOMAIN` | R2 public domain |

---

## Tech Stack

| Layer | Technology | Why |
|-------|-----------|-----|
| Framework | [NestJS](https://nestjs.com) | Structured, modular, TypeScript-first |
| Database | [PostgreSQL](https://www.postgresql.org) + [PostGIS](https://postgis.net) | Real-world geospatial queries in meters |
| ORM | [Prisma](https://www.prisma.io) | Type-safe, readable schema, auto migrations |
| Auth | JWT + Passport + DB-verified RBAC | Roles stored in DB — no trust-the-client |
| Storage | [Cloudflare R2](https://developers.cloudflare.com/r2/) | Zero egress fees, S3-compatible |
| Containerisation | Docker + Docker Compose | "Works on my machine" problem: solved |
| CI/CD | GitHub Actions | Automated test, build, and deploy |
