# NepalMart Backend — Starter

A modular monolith: one NestJS app, one Postgres database (with PostGIS for
"what's nearby" queries), no microservices, no Kafka, no Kubernetes. That's
deliberate — see `ROADMAP.md` for why, and for what to build next.

## What's here

- `prisma/schema.prisma` — the core data model (users, shops, products,
  riders, orders, transactions, payouts)
- `src/shops/` — a complete, working vertical slice: create a shop, fetch
  one, and find the nearest active shops to a customer's location. Copy
  this module's shape (`dto/` → `service.ts` → `controller.ts` →
  `module.ts`) for every domain you add next (products, orders, riders...)
- `src/health/` — a health-check endpoint, useful once you deploy this
  anywhere and want a load balancer or uptime check to have something to
  ping
- `src/prisma/` — a thin, shared wrapper so every module can talk to the
  database without re-opening connections

## Run it

**Prerequisites:** Node.js 20+, Docker (for local Postgres+PostGIS).

```bash
# 1. Start Postgres with PostGIS already enabled
docker compose up -d

# 2. Install dependencies
npm install

# 3. Point Prisma at your database and create the tables
cp .env.example .env
npx prisma migrate dev --name init

# 4. Run it
npm run start:dev
```

You should see `NepalMart backend running on http://localhost:3000`.

## Try it

```bash
# Health check
curl http://localhost:3000/health

# Create a shop (use real Kathmandu coordinates for your pilot area)
curl -X POST http://localhost:3000/shops \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Ram Kirana Store",
    "category": "grocery",
    "lat": 27.7172,
    "lng": 85.3240,
    "ownerPhone": "98XXXXXXXX"
  }'

# Note: a freshly created shop has status PENDING, not ACTIVE, so it won't
# show up in /nearby yet — that's intentional (someone should verify a shop
# before customers can order from it). Flip it to ACTIVE for testing via:
npx prisma studio
# then find the shop and change its status field, or run a raw UPDATE.

# Find shops near a point (radius in meters, default 3000)
curl "http://localhost:3000/shops/nearby?lat=27.7180&lng=85.3230&radiusMeters=2000"
```

`npx prisma studio` opens a browser-based table editor at
`http://localhost:5555` — the fastest way to look at and edit data by hand
while you're building, before you have an admin dashboard.

## Why these choices, briefly

- **NestJS over plain Express** — the module/controller/service/DTO
  structure below is opinionated on purpose. It's what keeps "modular
  monolith" from silently turning into "one giant file" as you add
  domains.
- **Prisma over TypeORM** — `prisma/schema.prisma` is the single
  most-readable description of your data model in the whole project;
  useful when you're the one explaining the schema to a future engineer
  or investor, not just the one querying it.
- **Raw SQL for the one geospatial query** — see the comment in
  `shops.service.ts`. Everything else stays ordinary, boring Prisma calls.
  Boring is correct at this stage.

See `ROADMAP.md` for what to build next, and what to deliberately not
build yet.
