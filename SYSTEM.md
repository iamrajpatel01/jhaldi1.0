# NepalMart Backend — System Documentation

> **Audience:** Any developer joining this project, doing a code review, or setting up for the first time.
> This document describes the complete architecture, security model, data flows, and every significant change made to this codebase.

---

## Table of Contents

1. [System Architecture](#1-system-architecture)
2. [Module Map](#2-module-map)
3. [Database Schema](#3-database-schema)
4. [Security Model](#4-security-model)
5. [API Reference](#5-api-reference)
6. [Key Data Flows](#6-key-data-flows)
7. [Infrastructure & DevOps](#7-infrastructure--devops)
8. [Changelog — All Hardening Changes](#8-changelog--all-hardening-changes)

---

## 1. System Architecture

NepalMart is a **modular monolith** — one NestJS application, one PostgreSQL database (with PostGIS), no microservices.

```
┌──────────────────────────────────────────────────────────────────┐
│                        CLIENT (Mobile / Web)                     │
└───────────────────────────────┬──────────────────────────────────┘
                                │ HTTPS
                                ▼
┌──────────────────────────────────────────────────────────────────┐
│                     NestJS Application                           │
│                                                                  │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌─────────────────┐ │
│  │  Guards  │  │  Pipes   │  │ Filters  │  │   Throttler     │ │
│  │ JWT+RBAC │  │Validation│  │ Prisma   │  │ 3-tier rate     │ │
│  │          │  │whitelist │  │ errors   │  │ limit           │ │
│  └──────────┘  └──────────┘  └──────────┘  └─────────────────┘ │
│                                                                  │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────┐   │
│  │  auth/   │  │  users/  │  │  shops/  │  │   orders/    │   │
│  │          │  │          │  │products/ │  │              │   │
│  └──────────┘  └──────────┘  └──────────┘  └──────────────┘   │
│                                                                  │
│  ┌──────────┐  ┌──────────┐  ┌──────────────────────────────┐  │
│  │  riders/ │  │ storage/ │  │   prisma/ (shared client)    │  │
│  └──────────┘  └──────────┘  └──────────────────────────────┘  │
└───────────────────────┬──────────────────────┬───────────────────┘
                        │                      │
              ┌─────────▼────────┐   ┌─────────▼──────────┐
              │  Neon PostgreSQL  │   │   Cloudflare R2    │
              │  + PostGIS        │   │   Object Storage   │
              └──────────────────┘   └────────────────────┘
```

### Design Principles

| Principle | Implementation |
|-----------|----------------|
| **Modular monolith** | Each domain (shops, orders, riders) is a self-contained NestJS module |
| **Security first** | JWT on all write endpoints, DB-verified RBAC, phone regex at the gate |
| **No trust-the-client** | User roles stored in DB and verified at login — the client cannot claim a role |
| **Atomic data** | All inventory changes happen inside Prisma transactions with race-condition guards |
| **PostGIS everywhere** | Both shop discovery and rider dispatch use `ST_DWithin` on geography types |
| **Zero egress cost** | Images bypass the server — clients upload directly to R2 via presigned URLs |

---

## 2. Module Map

### `src/auth/`
**Responsibility:** Login, JWT issuance, token verification, RBAC decorators.

| File | Purpose |
|------|---------|
| `auth.controller.ts` | `POST /auth/login`, `GET /auth/me` |
| `auth.service.ts` | Looks up actor by phone, **verifies DB role matches claimed role**, signs JWT |
| `auth.module.ts` | Registers `JwtModule` with env-only secret (no hardcoded fallback) |
| `jwt.strategy.ts` | Passport strategy — validates token signature, attaches `{ userId, role, phone }` to `req.user` |
| `jwt-auth.guard.ts` | NestJS guard — wraps Passport JWT strategy |
| `roles.guard.ts` | Reads `@Roles(...)` metadata and compares to `req.user.role` |
| `roles.decorator.ts` | `@Roles('ADMIN', 'SHOP_OWNER')` — sets metadata for `RolesGuard` |
| `dto/login.dto.ts` | `{ phone, role }` — `role` must be a valid `UserRole` enum value |

**Critical behaviour:** `AuthService.login()` fetches the user from the DB and throws `UnauthorizedException` if `user.role !== dto.role`. A `CUSTOMER` cannot claim to be an `ADMIN`.

---

### `src/users/`
**Responsibility:** User account management.

| File | Purpose |
|------|---------|
| `users.controller.ts` | `POST /users` (ADMIN only), `GET /users/:id` (JWT required) |
| `users.service.ts` | `create()` — checks for duplicate phone, writes to DB |
| `dto/create-user.dto.ts` | Validates name, Nepal phone regex, optional `UserRole` enum |

---

### `src/shops/`
**Responsibility:** Shop registration, geospatial discovery, order dashboard.

| File | Purpose |
|------|---------|
| `shops.controller.ts` | `POST /shops`, `GET /shops/nearby`, `GET /shops/:id`, `PATCH /shops/:id/status` (ADMIN), `GET /shops/:id/orders` |
| `shops.service.ts` | `findNearby()` uses `ST_DWithin` PostGIS raw query for geodetic accuracy |

---

### `src/shops/products/`
**Responsibility:** Product CRUD with automatic R2 image cleanup on delete.

| File | Purpose |
|------|---------|
| `products.controller.ts` | `POST` (ADMIN/SHOP_OWNER), `GET` (paginated), `GET :id`, `DELETE :id` (ADMIN/SHOP_OWNER) |
| `products.service.ts` | `remove()` calls `StorageService.deleteFileByUrl()` before deleting DB record |

---

### `src/orders/`
**Responsibility:** Multi-item checkout with atomic inventory reservation.

| File | Purpose |
|------|---------|
| `orders.controller.ts` | `POST /orders` (writes throttle), `PATCH /:id/status`, `GET /:id`, `GET /customer/:id` |
| `orders.service.ts` | Two-phase checkout pipeline inside a 5-second bounded transaction |
| `dto/create-order.dto.ts` | `customerId`, `shopId`, `paymentMethod` enum (`CASH`/`ESEWA`/`KHALTI`), `items[]` |
| `dto/update-order-status.dto.ts` | Validates against the order state machine enum |

---

### `src/riders/`
**Responsibility:** Rider lifecycle and geospatial dispatch.

| File | Purpose |
|------|---------|
| `riders.controller.ts` | `POST` (ADMIN only), `GET /nearest`, `PATCH /:id/location` (JWT), `PATCH /:id/status` (JWT) |
| `riders.service.ts` | `findNearestRiders()` uses `ST_DWithin` — identical to shops, measures in real meters |

---

### `src/storage/`
**Responsibility:** Cloudflare R2 presigned URL generation. Images never pass through the server.

| File | Purpose |
|------|---------|
| `storage.controller.ts` | `POST /storage/presigned-url` (ADMIN/SHOP_OWNER only) |
| `storage.service.ts` | `getUploadPresignedUrl()` — generates signed PUT URL; `deleteFileByUrl()` — extracts key and calls `DeleteObjectCommand` |

---

### `src/common/filters/`

| File | Purpose |
|------|---------|
| `global-exception.filter.ts` | Catches all exceptions. Translates Prisma codes to HTTP responses. |

---

## 3. Database Schema

### Models Overview

```
User ──────────────┐
  id (uuid)        │
  name             ├──< Address
  phone (unique)   │
  role (UserRole)  ├──< Order ──< OrderItem >── Product
  createdAt        │                │
                   │                ├──> Shop ──< Product
Rider              │                │
  id (uuid)        │                └──> Rider
  name             │
  phone (unique)   └──> Transaction (1:1 with Order)
  vehicleType
  status (RiderStatus)
  currentLat / currentLng (Float?)
```

---

## 4. Security Model

### Authentication Flow

```
POST /auth/login { phone, role }
         │
         ▼
  Look up actor by phone
  (users table or riders table depending on role)
         │
         ▼
  If USER: verify user.role === dto.role   ← DB-enforced, not client-trusted
  If RIDER: just verify phone exists
         │
         ├── Mismatch → 401 UnauthorizedException
         │
         ▼
  Sign JWT: { sub: actorId, phone, role }
  Return: { accessToken, userId, name, role, expiresIn }
```

### Rate Limiting (Three-Tier Throttler)

| Tier | Limit | Endpoints |
|------|-------|-----------|
| `reads` | 100 req / 60s | All routes (global default) |
| `writes` | 20 req / 60s | `POST /orders`, `PATCH /orders/:id/status` |
| `auth` | **3 req / 60s** | `POST /auth/login` |

---

## 5. API Reference

### Auth
- `POST /auth/login` (auth throttle: 3/min)
- `GET /auth/me` (JWT, skipped throttle)

### Users
- `POST /users` (JWT + ADMIN)
- `GET /users/:id` (JWT)

### Shops
- `POST /shops` (JWT)
- `GET /shops/nearby` (Public)
- `GET /shops/:id` (Public)
- `PATCH /shops/:id/status` (JWT + ADMIN)
- `GET /shops/:id/orders` (JWT)

### Products
- `POST /shops/:shopId/products` (JWT + ADMIN/SHOP_OWNER)
- `GET /shops/:shopId/products` (Public)
- `GET /shops/:shopId/products/:id` (Public)
- `DELETE /shops/:shopId/products/:id` (JWT + ADMIN/SHOP_OWNER)

### Orders
- `POST /orders` (JWT, writes throttle: 20/min)
- `PATCH /orders/:id/status` (JWT, writes throttle: 20/min)
- `GET /orders/:id` (JWT)
- `GET /orders/customer/:customerId` (JWT)

### Riders
- `POST /riders` (JWT + ADMIN)
- `GET /riders/nearest` (Public)
- `PATCH /riders/:id/location` (JWT)
- `PATCH /riders/:id/status` (JWT)

### Storage
- `POST /storage/presigned-url` (JWT + ADMIN/SHOP_OWNER)

### Health
- `GET /health` (Public)

---

## 6. Key Data Flows

### 6.1 Order Checkout (Multi-Item, Atomic)

```
POST /orders
│
├── Auth: JwtAuthGuard validates Bearer token
├── Throttle: writes tier (20/min)
├── DTO: whitelist strips unknown fields, validates paymentMethod enum
│
└── OrdersService.create() — $transaction({ timeout: 5000 })
    │
    ├── PHASE 1: Read & Validate (zero writes)
    │   ├── findMany all products in ONE query (no N+1)
    │   ├── Build productMap (O(1) lookups)
    │   ├── Verify all products belong to requested shop
    │   ├── Verify shop.status === 'ACTIVE'
    │   └── for each item: if product.stock < qty → throw 409
    │
    ├── PHASE 2: Atomic Decrements
    │   └── for each item:
    │       updateMany WHERE { id, stock: { gte: qty } }
    │       data: { stock: { decrement: qty } }
    │       → If updated.count === 0 → concurrent race → throw 409
    │       → If stock hits 0 → flip inStock = false
    │
    └── PHASE 3: Create Order
        └── tx.order.create() with nested items
```

---

## 7. Infrastructure & DevOps

```
docker compose up --build
```

Starts PostgreSQL PostGIS (`db`) and NestJS API (`api`).

---

## 8. Changelog — All Hardening Changes

1. **[SEC-01] Global Exception Filter** (`src/common/filters/global-exception.filter.ts`) - Translates Prisma errors (`P2002` → 409, `P2025` → 404, `P2003` → 400).
2. **[SEC-02] JWT Hardcoded Secret Removed** - Removed fallbacks from `auth.module.ts` and `jwt.strategy.ts`.
3. **[SEC-03] Endpoint Guards Applied** - All write routes protected with `JwtAuthGuard` and `RolesGuard`.
4. **[SEC-04] ADMIN-Only RBAC on Shop Status** - `PATCH /shops/:id/status` guarded with `@Roles('ADMIN')`.
5. **[SEC-05] DB-Verified Role Authentication** - Added `UserRole` enum in schema, verified in `AuthService.login()`.
6. **[SEC-06] Nepal Phone Regex Validation** - Added `@Matches(/^(\+977)?9[678]\d{8}$/)` across DTOs.
7. **[SEC-07] Strict Payment Method Enum** - Restricted `paymentMethod` to `CASH`, `ESEWA`, `KHALTI`.
8. **[FEAT-01] Cloudflare R2 Integration** - `StorageService` for presigned URL generation and file deletion.
9. **[FEAT-02] R2 Image Cleanup on Delete** - Product deletion purges images from Cloudflare R2.
10. **[FEAT-03] PostGIS Rider Dispatch** - `ST_DWithin` + `ST_Distance` geodetic calculation for riders.
11. **[FEAT-04] Atomic Inventory Reservation** - Two-phase checkout with atomic stock decrement and 5s timeout.
12. **[FEAT-05] Three-Tier Rate Limiting** - Configured 100/min (reads), 20/min (writes), 3/min (auth).
13. **[OPS-01] Docker Compose Stack & Docs** - Added API container, updated `.env.example`, `Dockerfile`, and `README.md`.
