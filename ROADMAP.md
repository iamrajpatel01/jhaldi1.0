# Roadmap — what to build, in order, and what to skip for now

## First: the one correction that changes how you read the Zepto blueprint

Zepto's blueprint is written for the **dark-store model** — the company
owns the inventory, in warehouses it controls, with staff who pick and pack
it. NepalMart is a **marketplace over shops you don't own**. That's not a
smaller version of the same architecture; parts of it are the wrong shape
entirely:

- No Warehouse Management Service — there's no warehouse. `Product.inStock`
  is a boolean a shop owner flips, not a pick-path a picker follows.
- No dark-store site-selection ML — you're not deciding where to build a
  warehouse, you're deciding which existing shops to onboard.
- "Real-time inventory sync" means "ask the shop to keep their stock
  toggle honest," not a Redis-cached warehouse ledger. Your own Problem &
  Solution doc's soft-confirm + rider-reports-wrong-stock idea is the right
  fix for this — build that, not a warehouse inventory system.

Everything else in the blueprint is a *scale* mismatch rather than a *shape*
mismatch — genuinely good engineering, for a company with hundreds of
engineers and 700,000 orders a day. You're not there yet, and the blueprint
itself says not to build like you are (see its own Section 13, Phase 0).

## Translation table

| Blueprint says | What you actually need right now |
|---|---|
| 18 microservices | One codebase — this repo. Split a piece off only when a specific team or table is genuinely the bottleneck |
| Kafka event streaming | Direct function calls inside the monolith. Revisit when you have services that can't share a database |
| DynamoDB for draft orders | Nothing — that fix exists because one Postgres table hit *billions* of rows. You'll have hundreds for a long time |
| MongoDB for catalog | A `Product` table with normal columns. Add a JSONB column if you ever need per-category custom attributes |
| OpenSearch | Postgres `WHERE name ILIKE` is plenty until you have thousands of products per shop |
| ClickHouse / StarRocks | Nothing — this exists to serve brand-partner analytics dashboards. You don't have brand partners yet |
| Kubernetes | A single small VPS, or a managed container platform (Fly.io, Render, a plain EC2 box). One process, one database |
| AI/ML (all of Section 10) | Nothing yet, for all of it. Demand forecasting needs demand history to forecast from. The blueprint's own Section 13 puts this in Phase 3 for a reason |
| PostGIS geofenced polygons | A radius check (`ST_DWithin`) — already in this starter. Polygons are a real upgrade, not a day-one need |
| Rider location every 3-5 sec | Yes, genuinely needed early — this is core to trust, not a scale feature. Build it in Milestone 2 below |
| Multi-PSP payment orchestration | eSewa + Khalti + cash, each verified server-side. An "orchestration layer" is overkill for two gateways |

## Build order

### Milestone 0 — validate without code
Already in your plan: WhatsApp Business, a Google Form, a spreadsheet as
the order board. Don't skip this by jumping straight into the code below —
it's still the fastest way to find out if shops keep stock lists honest and
customers actually order.

### Milestone 1 — "a customer can see shops and what's in them" (this repo)
- [x] Project scaffold, database, health check
- [x] Shop model + create/find-nearby
- [ ] **Your next file to write:** a `Products` module, same shape as
      `shops/` — `dto/create-product.dto.ts`, `products.service.ts`
      (create, list-by-shop, toggle `inStock`), `products.controller.ts`,
      `products.module.ts`. Copy `shops/` file-for-file and rename.
- [ ] An `Orders` module implementing exactly the state machine we
      diagrammed earlier: `PLACED → CONFIRMED → PREPARING → READY →
      RIDER_ASSIGNED → PICKED_UP → DELIVERED`. No payment integration yet,
      no rider matching yet — just the state transitions and who's allowed
      to trigger each one (customer places; shop confirms/prepares/marks
      ready; system/rider handles the rest).
- [ ] For "an admin can see what's happening": don't hand-build a
      dashboard yet. Point Retool or Appsmith at this same Postgres
      database. You'll rebuild this properly later; today it should cost
      you an afternoon, not a sprint.

### Milestone 2 — "a rider can actually deliver it"
- [ ] `Riders` module — same CRUD shape again, plus a `findAvailableNearby`
      method that's a near-copy of `ShopsService.findNearby`, just
      querying `riders` instead of `shops` and filtering `status =
      'AVAILABLE'`
- [ ] Dispatch: when an order hits `READY`, query nearest available rider,
      set `Order.riderId`, flip rider to `ON_DELIVERY`. A single function
      call is fine — this is the "MVP version" dispatch logic from the
      technical plan we discussed earlier (nearest rider, short timeout,
      cascade to next if no response), not the VRP-solver version from
      the blueprint
- [ ] Rider-facing screen: view assigned order, mark picked up / delivered.
      A plain mobile-responsive web page is genuinely fine here before you
      build a native rider app — you want to learn whether the *flow*
      works before investing in a dedicated app
- [ ] Cash-only settlement for now. The payment gateways come next,
      deliberately, once the delivery loop itself works end to end

### Milestone 3 — "money moves for real"
- [ ] eSewa integration — initiate server-side, redirect the customer, and
      independently confirm via eSewa's transaction-status API before
      marking `Transaction.verified = true`. Never trust the redirect
      alone
- [ ] Khalti integration — same shape: initiate, redirect, confirm via
      their lookup API
- [ ] The `ShopPayout` weekly job: sum each shop's `DELIVERED` orders,
      commission-adjusted, since their last payout; mark paid; this is
      what turns your existing revenue-sharing plan into something a shop
      owner can actually trust

### Milestone 4 — "it survives contact with reality"
- [ ] The 90-second soft-confirm timeout on new orders, and a rider-side
      "this item wasn't actually in stock" report — this is Problem 2 from
      your own research, and it matters more than it looks like it does
      once you have real shops with real, occasionally-wrong stock lists
- [ ] A "city paused" switch for bandh days: one admin action that stops
      new dispatch, SMS's active customers (not just push — data may be
      the first thing to go), and marks delivery as unavailable
- [ ] Phone OTP verification and a new-account order-value cap — Problem 7
      from your own research, cheap insurance against fake orders

## What's deliberately not on this list

Kafka, DynamoDB, MongoDB, OpenSearch, ClickHouse, Kubernetes, Terraform,
feature-flag platforms, chaos engineering, and every item in the AI/ML
section. Not because they're bad ideas — because every one of them exists
in the Zepto blueprint to solve a scale problem you don't have yet. Building
them now is time not spent finding out whether shops and customers actually
want this. Revisit this list when a *specific, current* pain point points
you back to it — not before.
