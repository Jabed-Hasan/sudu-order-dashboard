# Production Order Dashboard

A production-order module for an ERP/MES platform. Manufacturing managers can see every production order, create new ones, move them through their life cycle and see at a glance which ones need attention first.

- **Frontend:** Vue 3, Pinia, TypeScript, Vite
- **Backend:** Node.js, Express 5, TypeScript, REST under `/api/v1`
- **Database:** PostgreSQL (any provider through `DATABASE_URL`; an embedded Postgres runs locally with no install)
- **Extras:** JWT authentication with roles, a seven-status life cycle, order editing and soft delete, an explainable priority score, audit history, optimistic locking, light and dark themes, CI, one-project Vercel deployment

## Live demo

**https://sudu-order-dashboard.vercel.app**

On the sign-in page, click one of the demo accounts to sign in straight away:

| Account | Email | Password | Can do |
|---|---|---|---|
| Manager | `manager@plant.test` | `demo1234` | Everything, including delete |
| Planner | `planner@plant.test` | `demo1234` | Create, edit and change status |
| Viewer | `viewer@plant.test` | `demo1234` | Read only |

Hosted on Vercel (dashboard and API in one project, functions in Tokyo) with a Supabase PostgreSQL database. API health: [`/api/v1/health`](https://sudu-order-dashboard.vercel.app/api/v1/health).

### Screenshots

**Dashboard:** sidebar with saved views, overview figures, the 14-day due-date chart and orders by status.

![Dashboard in light mode: sidebar with saved views, overview figures, 14-day due-date chart, orders by status](docs/screenshots/dashboard-light.png)

**Table view:** every order with its status, due date, priority score and the actions its current status allows, sorted by priority.

![Table view in light mode: order ID, product, quantity, status, due date, priority and row actions](docs/screenshots/table-light.png)

**Board view:** one column per status with its order count and units. Each card shows its priority, quantity and due date, the status actions it allows, and Edit and Delete under the same rules as the table.

![Board view in light mode: one column per status, each card with its priority, due date, status actions, and edit and delete buttons](docs/screenshots/board-light.png)

**Board on a phone:** one status at a time, picked from tabs with their counts. Buttons are 44 px tall, and New order stays at the bottom of the screen.

<img src="docs/screenshots/board-phone-light.png" width="360" alt="Board view on a phone: status tabs, the Pending column, a card with Start, Hold, Edit and Delete, and a New order button at the bottom">

**Order details:** the status path, allowed actions, the priority breakdown and the activity history.

![Order detail panel in light mode: status steps, actions, details, priority breakdown and activity history](docs/screenshots/detail-light.png)

**New order form:** quick picks for quantity and due date; the priority preview fills in as you type.

![New production order form in light mode with quantity and due-date quick picks and a priority preview](docs/screenshots/new-order-light.png)

**Sign-in:** one-click demo accounts for each role, or email and password.

![Sign-in page in light mode with one-click demo accounts for manager, planner and viewer](docs/screenshots/sign-in-light.png)

**Dark theme:** the board view with the theme switched from the header.

![Board view in dark mode: one column per status, each card with its priority, due date, status actions, and edit and delete buttons](docs/screenshots/board-dark.png)

---

## Contents

1. [Live demo](#live-demo)
2. [What it does](#what-it-does)
3. [Requirements checklist](#requirements-checklist)
4. [Quick start](#quick-start)
5. [Configuration](#configuration)
6. [Deploying to Vercel](#deploying-to-vercel)
7. [Architecture](#architecture)
8. [Data model](#data-model)
9. [API reference](#api-reference)
10. [The priority score](#the-priority-score)
11. [Security](#security)
12. [Technical choices](#technical-choices)
13. [Testing strategy](#testing-strategy)
14. [Scalability and the path to microservices](#scalability-and-the-path-to-microservices)
15. [Assumptions](#assumptions)
16. [For non-technical stakeholders](#for-non-technical-stakeholders)
17. [AI Usage Log](#ai-usage-log)

---

## What it does

| Screen | What a user can do |
|---|---|
| Sign in | One click on a demo account (manager, planner or viewer) signs in; email and password also work. |
| Overview | Overdue, due this week, open orders, units in production and on-time rate; a 14-day chart of open orders by due date and status; the share of every status. Every figure, bar and status row filters the list. |
| Order list | Order ID, Product, Quantity, Status, Due date and Priority. Saved views (open, high priority, due this week, overdue, large runs), search, status filter, sorting, paging. Table or board layout; board cards carry Edit and Delete like table rows. On a phone, table rows become labelled cards and the board shows one status at a time, picked from tabs. |
| Life cycle | Pending → In progress → Quality check → Completed, with On hold, Rework, Reject, Cancel, Reopen and Restore. Each row shows the next allowed steps; reject and cancel ask for a reason. |
| New and edit order | Product name, quantity (number input) and due date (date picker). Errors show next to each field before anything is sent, and a live preview shows the priority the order will get. Editing sends only the fields that changed. |
| Delete order | Managers can delete pending, rejected or cancelled orders after confirming. The order leaves every list; its history is kept. |
| Order detail | All fields, why the order has its priority, and the full history: status changes, field edits with before and after values, and reasons. |
| Live updates | When anyone creates, moves, edits or deletes an order, every open dashboard shows it within about 5 seconds, with no reload. An open order drawer updates too. |
| Sidebar | Expanded with labels, the saved views and their counts, or collapsed to an icon rail. Switched with a button or the `[` key and remembered. |
| Themes | Light (default) and dark, switched from the header and remembered. |

Roles: a **viewer** can read everything but sees no write controls; a **planner** can create, edit and change status; a **manager** can also delete. The API enforces this, not only the UI.

## Requirements checklist

| Brief item | Where it is |
|---|---|
| Vue 3 single-page dashboard | `client/` |
| List with Order ID, Product Name, Quantity, Status, Due Date | `client/src/components/OrdersTable.vue` |
| Create form: product name, numeric quantity, date picker | `client/src/components/OrderFormDrawer.vue` |
| Button to update status | Row actions in `client/src/components/OrdersTable.vue`, all actions in `OrderDetailDrawer.vue`; allowed moves in `shared/orders.ts` |
| Responsive and accessible | Labelled cards under 600px; on a phone the board shows one status at a time from tabs, with 44 px buttons; labelled controls, `aria-sort`, `aria-pressed`, `aria-invalid`, live regions, skip link, focus trapped in drawers and dialogs and returned on close, reduced-motion support |
| Pinia state management | `client/src/stores/` |
| `GET /api/orders`, `POST /api/orders`, `PATCH /api/orders/:id` | `server/src/app/modules/Order/`; served at `/api/v1/orders` and, as written in the brief, at `/api/orders` |
| Input validation (positive quantity, valid date) | `shared/orders.ts`: one Zod schema used by both the form and the API |
| Database | PostgreSQL; schema in `server/src/database/migrations.ts`, seed data in `server/src/database/seed.ts` |
| Error handling with proper status codes | `server/src/app/middlewares/globalErrorHandler.ts`; see [error codes](#errors) |
| At least two backend unit tests (Jest or Mocha) | 78 server-side Jest tests: 50 API tests in `server/test/` (Jest + Supertest) and 28 shared-rule tests in `shared/*.test.ts` |
| Optional frontend test (Vue Test Utils) | 28 client tests in `client/test/` (Jest + Vue Test Utils), including the order table and the board |
| Testing strategy | [Testing strategy](#testing-strategy) |
| Scalability and microservices plan | [Scalability](#scalability-and-the-path-to-microservices) |
| README sections, stakeholder paragraph | This file |
| Source code for frontend and backend in one repository | `client/`, `server/`, `shared/`, `api/`; why one repository: [Technical choices](#technical-choices) |
| AI Usage Log | [AI Usage Log](#ai-usage-log) |
| Optional: JWT authentication | `server/src/app/modules/Auth/`, `server/src/app/middlewares/auth.ts` |
| Optional: AI-style priority score | `shared/priority.ts` (mirrored in SQL for sorting) |
| Optional: deployment | `vercel.json` + `api/index.ts`; steps in [Deploying to Vercel](#deploying-to-vercel) |

## Quick start

Requirements: **Node.js 20.12 or later** and npm. Nothing else: no database to install.

```bash
git clone https://github.com/Jabed-Hasan/sudu-order-dashboard.git
cd sudu-order-dashboard
npm install
npm run dev
```

Open **http://localhost:5173** and click one of the demo accounts on the sign-in screen. One click signs in (the password is `demo1234` for all three):

| Email | Role | Can do |
|---|---|---|
| `manager@plant.test` | manager | everything, including delete |
| `planner@plant.test` | planner | create, edit and change status |
| `viewer@plant.test` | viewer | read only |

`npm run dev` starts the API on port 3000 and the Vite dev server on 5173, which forwards `/api` to the API. On first start the API creates the schema and seeds 36 demo orders into an embedded PostgreSQL ([PGlite](https://pglite.dev)) stored in `.data/`.

To use your own PostgreSQL instead, set `DATABASE_URL` in `.env` (copy `.env.example`).

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | API (watch mode) + dashboard with hot reload |
| `npm test` | All 106 Jest tests (API, shared rules, components, store) |
| `npm run test:server` / `test:client` | One Jest project: the API and shared rules, or the dashboard |
| `npm run test:watch` | Jest in watch mode |
| `npm run typecheck` | TypeScript checks for server and client |
| `npm run build` | Typecheck the client and build it into `dist/` |
| `npm run db:migrate` | Create or update the schema in the target database |
| `npm run db:seed` | Add demo users and orders if the database has no users |
| `npm run db:reset` | Drop everything, migrate and seed again |

## Configuration

All variables are optional locally. See `.env.example`.

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | embedded PGlite | PostgreSQL connection string. **Required on Vercel.** |
| `DATABASE_SSL` | `verify` for remote hosts | `verify`, `no-verify` (e.g. RDS without its CA bundle) or `disable` (local only) |
| `DATABASE_CA` | unset | PEM certificate of the database's CA when it is not a public one (Supabase, RDS); certificates are still verified |
| `JWT_SECRET` | dev-only value | **Required in production**, at least 32 characters. The API refuses to start without it. |
| `JWT_EXPIRES_IN` | `3600` | Session length in seconds |
| `PLANT_TIME_ZONE` | `UTC` | IANA time zone that decides "today", "overdue" and "due this week" |
| `CORS_ORIGINS` | empty | Comma-separated origins allowed cross-origin. Empty means same-origin only (the Vercel setup). |
| `LOGIN_RATE_LIMIT` | `10` | Sign-in attempts per IP per 15 minutes |
| `PORT` | `3000` | Local API port |

## Deploying to Vercel

One Vercel project serves both halves: Vite builds the dashboard into `dist/`, and `api/index.ts` exports the Express app as one serverless function. `vercel.json` sends every `/api/*` request to it. The browser sees a single origin, so no CORS is needed. `vercel.json` also runs the function in `hnd1` (Tokyo), next to the demo database; set `regions` to the Vercel region closest to yours, because every API request makes several database round trips.

1. **Create a database.** Any PostgreSQL works. Free options: [Neon](https://neon.tech) or [Supabase](https://supabase.com). Use the **pooled** connection string. For Amazon RDS, see the note below.
2. **Create the schema and demo data** from your machine, pointing at that database:
   ```bash
   DATABASE_URL="postgresql://…" npm run db:migrate
   DATABASE_URL="postgresql://…" npm run db:seed
   ```
3. **Import the repository in Vercel.** The build settings come from `vercel.json`.
4. **Add environment variables** in Vercel → Settings → Environment Variables:
   - `DATABASE_URL`: the connection string
   - `JWT_SECRET`: generate with `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`
   - `PLANT_TIME_ZONE`: for example `Asia/Kuala_Lumpur`
   - `DATABASE_CA`: only for Supabase or RDS (see below)
5. **Deploy**, then check `https://<your-app>.vercel.app/api/v1/health`. It answers `{"success":true,…,"data":{"status":"ok"}}` when the database is reachable.

**Supabase:** use the **Transaction pooler** connection string (port 6543). Supabase signs its certificates with its own CA, which Node does not trust by default, so the connection fails with `SELF_SIGNED_CERT_IN_CHAIN`. Download the certificate (Project Settings → Database → SSL Configuration) and set its contents as `DATABASE_CA`, both in Vercel and when running `db:migrate` and `db:seed`. Certificates are still fully verified.

**Amazon RDS:** make the instance reachable from Vercel (Vercel uses dynamic IPs, so this usually means a public endpoint with a strong password and TLS). Keep `DATABASE_SSL=verify` and set `DATABASE_CA` to the Amazon RDS CA bundle for your region. Serverless functions open many short-lived connections, so put **RDS Proxy** in front of the database. Each function instance already caps its own pool at 3 connections.

## Architecture

The whole project is three parts: the dashboard in the browser, the Express API, and one PostgreSQL database. Both the dashboard and the API are deployed as one Vercel project.

```mermaid
flowchart TB
  User(["Manager, planner or viewer"])
  App["<b>Dashboard</b><br/>Vue 3 + Pinia"]

  subgraph API["<b>Express API</b> · /api/v1"]
    direction LR
    AuthAPI["<b>Auth and user API</b><br/>POST /auth/login<br/>GET /auth/me"]
    OrdersAPI["<b>Orders API</b><br/>GET /orders<br/>POST /orders<br/>PATCH /orders/:id<br/>DELETE /orders/:id<br/>GET /orders/summary<br/>GET /orders/changes"]
    HealthAPI["<b>Health API</b><br/>GET /health"]
  end

  DB[("<b>PostgreSQL</b><br/>users · orders · order_events")]

  User --> App
  App -- "requests with the sign-in token<br/>checks for changes every 5 s" --> API
  AuthAPI --> DB
  OrdersAPI --> DB
  HealthAPI --> DB
```

Every request to the Orders API takes the same path through the server:

```mermaid
flowchart LR
  R["Request"] --> T["Check sign-in<br/>and role"] --> V["Validate<br/>the input"] --> B["Apply business rules<br/>(status flow, locking)"] --> S["Read or write<br/>the database"] --> A["Response"]
```

The validation rules, statuses and priority formula live in `shared/`, so the dashboard and the API use the same code for them.

### Layers

The backend follows the **module pattern**: each feature is a folder holding all its layers, so a feature can be read, changed or later split out without touching the others.

```
server/src/
├── app.ts                    Express app: security headers, JSON limit, routes, error handler
├── server.ts                 Local entry: connect, migrate, seed, listen
├── config/                   Environment validated once at start-up (Zod)
├── database/                 Db interface, pg + PGlite drivers, migrations, seed, CLI
├── helpers/                  jwtHelper, passwordHelper, paginationHelper, clock
├── utils/sendResponse.ts     The { success, message, meta, data } envelope
└── app/
    ├── routes/index.ts       moduleRoutes: /health, /auth, /orders
    ├── middlewares/          auth, validateRequest, globalErrorHandler, notFound
    ├── errors/ApiError.ts    Errors meant for the client
    └── modules/
        ├── Auth/             routes · controller · service · validation · interface
        ├── User/             repository · constant · interface
        ├── Order/            routes · controller · service · validation · repository · constant · interface
        └── Health/           routes · controller
api/index.ts                  Vercel entry: connects to DATABASE_URL, exports the same app
shared/                       Contract used by client and server: schemas, status rules, priority, types
client/src/
├── api/                      http.ts (fetch wrapper), auth.api.ts, orders.api.ts
├── stores/                   Pinia: auth, orders, ui (open overlays), toasts
├── components/               Overview, table, board, form drawer, detail drawer, confirm dialog, command palette, …
├── lib/                      Dates, formatting, focus trap, theme, preferences, live updates
├── views/                    LoginView, DashboardView
└── styles/main.css           Design tokens and shared styles
```

| Layer | Responsibility | Knows about |
|---|---|---|
| Route | URL, HTTP method, which middlewares run | Express |
| Middleware | Authentication, role check, body validation | JWT, Zod |
| Controller | Read the request, call the service, send the envelope | HTTP, not SQL |
| Service | Business rules: life cycle, locking, derived fields | Neither HTTP nor SQL |
| Repository | Every SQL statement, always parameterised | The `Db` interface only |

### One request, end to end: "Pass QC on PO-2026-0014"

1. The user clicks **Pass QC**. The orders store sends `PATCH /api/v1/orders/14` with `{ "status": "completed", "version": 3 }`: the version the user was looking at.
2. `auth(planner, manager)` verifies the JWT and the role. A viewer gets `403` here.
3. `validateRequest` checks the body against the shared schema.
4. The service loads the order. If its version is no longer 3, it answers `409 VERSION_CONFLICT`. If Quality check → Completed were not allowed, it answers `409 INVALID_TRANSITION`.
5. The repository runs, in **one transaction**:
   `UPDATE orders SET status='completed', version=version+1, completed_on=today … WHERE id=14 AND version=3 AND status='quality_check' AND deleted_at IS NULL`
   and then inserts the audit row into `order_events`. If another request changed the order a millisecond earlier, the `UPDATE` matches no row and the client gets a `409` instead of silently overwriting.
6. The store shows a confirmation and refreshes the list and summary.

## Data model

```mermaid
erDiagram
  users ||--o{ orders : "created_by"
  users ||--o{ order_events : "actor_id"
  orders ||--o{ order_events : "order_id"

  users {
    integer id PK
    text email UK "case-insensitive lookup"
    text name
    text password_hash "bcrypt, cost 12"
    text role "viewer | planner | manager"
    timestamptz created_at
  }
  orders {
    integer id PK
    text order_no UK "PO-YYYY-NNNN, from a sequence"
    text product_name "2-120 chars"
    integer quantity "1 to 1,000,000"
    text status "pending | in_progress | on_hold | quality_check | completed | rejected | cancelled"
    date due_date
    date completed_on "set only when completed"
    integer version "optimistic lock, starts at 1"
    integer created_by FK
    timestamptz created_at
    timestamptz updated_at
    timestamptz deleted_at "soft delete"
    integer deleted_by FK "set only when deleted"
  }
  order_events {
    integer id PK
    integer order_id FK "ON DELETE CASCADE"
    text kind "created | status_changed | updated | deleted"
    text from_status "null on creation"
    text to_status
    jsonb changes "field edits: before and after"
    text note "reason for reject or cancel, max 300"
    integer actor_id FK
    timestamptz at
  }
```

The database enforces the rules too, not only the API: `CHECK` constraints on name length, quantity range, status values and `version ≥ 1`, plus `completed_on IS NOT NULL` exactly when the status is completed and `deleted_by` only on deleted rows. Indexes: `(status, due_date)` for filtered lists and overdue counts and `(created_at DESC, id DESC)` for newest-first lists, both partial on live rows (`WHERE deleted_at IS NULL`), and `order_events(order_id, at)` for history. Schema changes are forward-only migrations (`001_initial_schema`, `002_statuses_edits_soft_delete`).

Calendar dates are real `DATE` columns. Both drivers are configured to return them as `YYYY-MM-DD` strings rather than JavaScript `Date` objects: a `Date` is a moment in time, so it would shift a day on any server east of UTC.

## API reference

**Base path:** `/api/v1` is canonical. Every route also answers at `/api`, so the paths in the brief work as written: `GET /api/orders`, `POST /api/orders`, `PATCH /api/orders/:id`.

**Authentication:** every route except sign-in and health needs `Authorization: Bearer <accessToken>`, the token returned by sign-in.

**Envelope:** every response has the same shape.

```jsonc
// success
{ "success": true, "message": "Orders retrieved successfully.", "meta": { "page": 1, "limit": 10, "total": 36, "totalPages": 4 }, "data": [ … ] }
// failure
{ "success": false, "message": "Some fields need attention.", "errorCode": "VALIDATION_ERROR",
  "errorDetails": { "quantity": "Quantity must be a whole number greater than 0." } }
```

### Endpoints at a glance

| Method | Path | Access | Purpose |
|---|---|---|---|
| `POST` | `/api/auth/login` | anyone | Sign in; returns a token and the user |
| `GET` | `/api/auth/me` | signed in | The signed-in user |
| `GET` | `/api/orders` | signed in | **Retrieve a list of production orders** (paged, filtered, sorted) |
| `GET` | `/api/orders/summary` | signed in | Figures for the dashboard overview |
| `GET` | `/api/orders/changes` | signed in | A marker that changes whenever any order changes; the dashboard checks it to update itself |
| `GET` | `/api/orders/:id` | signed in | One order with its full history |
| `POST` | `/api/orders` | planner, manager | **Create a new production order** |
| `PATCH` | `/api/orders/:id` | planner, manager | **Update an order**: its status, its details, or both |
| `DELETE` | `/api/orders/:id` | manager | Delete an order (soft delete) |
| `GET` | `/api/health` | anyone | API and database check |

### Authentication and users

Users are created by the seed (one per role: manager, planner, viewer); there is no sign-up or user-management endpoint, because in a real plant users would come from the company's identity provider. Passwords are stored as bcrypt hashes.

**`POST /api/auth/login`** signs a user in. Rate-limited to 10 attempts per 15 minutes per IP.

```jsonc
// request
{ "email": "planner@plant.test", "password": "demo1234" }

// 200
{ "success": true, "message": "Signed in successfully.",
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIs…",
    "expiresAt": "2026-12-14T13:52:14.534Z",
    "user": { "id": 2, "email": "planner@plant.test", "name": "Dev Patel", "role": "planner" } } }

// 401: wrong email or wrong password (one message for both)
{ "success": false, "message": "Email or password is incorrect.", "errorCode": "UNAUTHORIZED" }
```

**`GET /api/auth/me`** returns the user the token belongs to: `{ "id": 2, "email": "planner@plant.test", "name": "Dev Patel", "role": "planner" }`. The dashboard uses it to restore a session after a reload.

### Orders

#### The order object

| Field | Type | Notes |
|---|---|---|
| `id` | integer | Internal id, used in URLs |
| `orderNo` | string | Readable order ID, `PO-YYYY-NNNN`, assigned by the server |
| `productName` | string | 2–120 characters, trimmed |
| `quantity` | integer | 1 to 1,000,000 |
| `status` | string | `pending`, `in_progress`, `on_hold`, `quality_check`, `completed`, `rejected`, `cancelled` |
| `dueDate` | string | `YYYY-MM-DD` (a calendar date, no time zone) |
| `completedOn` | string or null | Set when the order is completed |
| `version` | integer | Goes up by one on every change; send it back to update safely |
| `createdBy` | string | Name of the user who created it |
| `createdAt`, `updatedAt` | string | ISO timestamps |
| `overdue` | boolean | Open and past its due date, in the plant's time zone |
| `priority` | object or null | `{ score, band, urgencyPoints, volumePoints, reasons[] }`; null for completed, rejected and cancelled orders |

#### `GET /api/orders`: list production orders

Query parameters (all optional):

| Parameter | Default | Meaning |
|---|---|---|
| `page`, `limit` | `1`, `10` | Paging; `limit` up to 100 |
| `searchTerm` | | Order ID or product name, case-insensitive |
| `status` | | One of the seven statuses |
| `open` | | `true`: pending, in progress, on hold or quality check |
| `overdue` | | `true`: open and past due |
| `minPriority` | | Score from 0 to 100, for example `70` for high priority |
| `minQuantity` | | For example `5000` for large runs |
| `dueFrom`, `dueTo` | | Due-date range, `YYYY-MM-DD`; `dueFrom` may not be after `dueTo` |
| `sortBy` | `priority` | `priority`, `dueDate`, `createdAt`, `quantity`, `productName`, `orderNo`, `status` |
| `sortOrder` | `desc` for priority | `asc` or `desc` |

Unknown parameters are rejected with `400`, so a typo never silently returns an unfiltered list.

```jsonc
// GET /api/orders?status=pending&limit=1  →  200
{ "success": true, "message": "Orders retrieved successfully.",
  "meta": { "page": 1, "limit": 1, "total": 7, "totalPages": 7 },
  "data": [ {
    "id": 5, "orderNo": "PO-2026-0005", "productName": "Motor mount MM-8", "quantity": 5000,
    "status": "pending", "dueDate": "2026-12-16", "completedOn": null, "version": 1,
    "createdBy": "Rina Okafor", "createdAt": "2026-11-23T12:21:40.434Z", "updatedAt": "2026-11-23T12:21:40.434Z",
    "overdue": false,
    "priority": { "score": 93, "band": "high", "urgencyPoints": 61, "volumePoints": 32,
                  "reasons": ["Due in 2 days: urgency 93% → +61", "5,000 units: volume 92% → +32"] } } ] }
```

#### `GET /api/orders/summary`: dashboard figures

```jsonc
// 200 (abridged: dueSoon.days has one entry per day for 14 days)
{ "success": true, "message": "Order summary retrieved successfully.",
  "data": {
    "total": 36, "open": 23,
    "byStatus": { "pending": 7, "in_progress": 9, "on_hold": 4, "quality_check": 3, "completed": 9, "rejected": 2, "cancelled": 2 },
    "overdue": 3, "dueThisWeek": 6, "highPriority": 12, "largeRuns": 10,
    "unitsInProgress": 38090, "completedOnTime": 9, "onTimeRate": 1,
    "dueSoon": {
      "overdue": { "pending": 0, "in_progress": 2, "on_hold": 1, "quality_check": 0 },
      "days": [ { "date": "2026-12-16", "counts": { "pending": 1, "in_progress": 1, "on_hold": 0, "quality_check": 1 } }, … ] } } }
```

#### `GET /api/orders/changes`: has anything changed?

```jsonc
// 200
{ "success": true, "message": "Change marker retrieved successfully.", "data": { "marker": "120.143" } }
```

Every create, status change, edit and delete writes a row to `order_events` in the same transaction, so the marker (the number of those rows and the newest id) changes with every write. An open dashboard asks for it every 5 seconds while the tab is visible, and again when the user returns to the tab. When the marker differs from the one it saw last, the dashboard reloads the list, the figures and any open order. This is polling rather than a held-open connection because the API runs as Vercel serverless functions, which cannot keep a connection open.

#### `GET /api/orders/:id`: one order with its history

Returns the order object plus `events`, oldest first. Each event records who did what and when: creation, status changes (with the reason for reject or cancel) and field edits with before and after values.

```jsonc
"events": [
  { "id": 100, "kind": "created", "fromStatus": null, "toStatus": "pending", "changes": null, "note": null, "actor": "Dev Patel", "at": "2026-12-14T12:52:26.260Z" },
  { "id": 101, "kind": "updated", "fromStatus": "pending", "toStatus": "pending", "changes": { "quantity": { "from": 40, "to": 60 } }, "note": null, "actor": "Dev Patel", "at": "2026-12-14T12:52:26.269Z" }
]
```

#### `POST /api/orders`: create a production order

```jsonc
// request
{ "productName": "Gearbox housing GH-3", "quantity": 40, "dueDate": "2027-01-15" }

// 201, with header  Location: /api/orders/37
{ "success": true, "message": "Order PO-2026-0037 created.",
  "data": { "id": 37, "orderNo": "PO-2026-0037", "productName": "Gearbox housing GH-3", "quantity": 40,
            "status": "pending", "dueDate": "2027-01-15", "version": 1, "overdue": false,
            "priority": { "score": 14, "band": "low", … }, … } }

// 400: every invalid field is reported at once
{ "success": false, "message": "Some fields need attention.", "errorCode": "VALIDATION_ERROR",
  "errorDetails": {
    "productName": "Enter a product name of at least 2 characters.",
    "quantity": "Quantity must be a whole number greater than 0.",
    "dueDate": "Due date cannot be in the past." } }
```

New orders start as `pending`. The due date may not be in the past.

#### `PATCH /api/orders/:id`: update an order

One endpoint updates the status, the details, or both in one request and one transaction.

| Body field | When |
|---|---|
| `status` | Move the order along its life cycle (table below) |
| `note` | The reason; **required** to reject or cancel, up to 300 characters |
| `productName`, `quantity`, `dueDate` | Edit the details; only open orders can be edited |
| `version` | The version you are looking at. **Required** when editing details, recommended for status changes. If the order has changed since, the API answers `409 VERSION_CONFLICT` instead of overwriting. |

Allowed status changes:

| From | To |
|---|---|
| `pending` | `in_progress` (Start), `on_hold`, `rejected`, `cancelled` |
| `in_progress` | `quality_check` (Send to QC), `on_hold`, `cancelled` |
| `on_hold` | `in_progress` (Resume), `pending` (Back to queue), `cancelled` |
| `quality_check` | `completed` (Pass QC), `in_progress` (Rework), `rejected` |
| `completed` | `in_progress` (Reopen) |
| `rejected` | `pending` (Reopen) |
| `cancelled` | `pending` (Restore) |

```jsonc
// change status
{ "status": "in_progress", "version": 1 }
// edit details
{ "quantity": 60, "dueDate": "2027-01-20", "version": 2 }
// cancel, with the reason
{ "status": "cancelled", "note": "Customer withdrew the order.", "version": 3 }

// 200: the updated order, with version increased by one
{ "success": true, "message": "Order PO-2026-0037 updated.", "data": { "id": 37, "status": "in_progress", "version": 2, … } }
```

Rules and errors:

- A step the life cycle does not allow: `409 INVALID_TRANSITION`, for example `"PO-2026-0037 cannot move from In progress to Completed."`
- Reject or cancel without a reason: `400 VALIDATION_ERROR` with `errorDetails.note`.
- Editing a completed, rejected or cancelled order: `409 ORDER_LOCKED`; reopen it first.
- A changed due date in the past: `400`. An overdue order can keep its existing date.
- A stale `version`: `409 VERSION_CONFLICT`, `"PO-2026-0037 was changed by someone else. Reload to see the latest version."`
- A request that changes nothing writes nothing and returns the order as it is.

#### `DELETE /api/orders/:id?version=`: delete an order

Managers only. Allowed for `pending`, `rejected` and `cancelled` orders; the order disappears from every list and count, and its history is kept. `version` is optional and works as in `PATCH`.

```jsonc
// 200
{ "success": true, "message": "Order PO-2026-0038 deleted.", "data": { "id": 38, "orderNo": "PO-2026-0038" } }
// 409: work has started, so cancel instead of deleting
{ "success": false, "message": "PO-2026-0038 is in progress and cannot be deleted. Cancel it instead to keep its history.", "errorCode": "ORDER_LOCKED" }
// 403: a planner or viewer
{ "success": false, "message": "Your role (planner) is not allowed to do this. It needs: manager.", "errorCode": "FORBIDDEN" }
```

### Health

**`GET /api/health`** runs `SELECT 1` against the database, so a `200` means both the API and its database are working: `{ "success": true, "message": "Service is healthy.", "data": { "status": "ok", "time": "…" } }`. If the database cannot be reached, the request fails with a `500`.

### Errors

| Status | `errorCode` | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | A field, query parameter or id is invalid; `errorDetails` names each field |
| 400 | `INVALID_JSON` | The body is not valid JSON |
| 401 | `UNAUTHORIZED` | No token, an invalid or expired token, or wrong email/password (one message for both, so emails cannot be probed) |
| 403 | `FORBIDDEN` | The role is not allowed: viewers cannot write, and only managers delete |
| 404 | `NOT_FOUND` | No such order (or it was deleted), or no such route |
| 409 | `INVALID_TRANSITION` | The life cycle does not allow that move |
| 409 | `VERSION_CONFLICT` | Someone else changed the order first |
| 409 | `ORDER_LOCKED` | Editing a closed order, or deleting an order that is not pending, rejected or cancelled |
| 409 | `DUPLICATE` | A unique value already exists |
| 413 | `PAYLOAD_TOO_LARGE` | The body is over 10 kB |
| 429 | `TOO_MANY_REQUESTS` | Too many sign-in attempts from one address |
| 500 | `INTERNAL_ERROR` | Anything unexpected. Logged on the server; the client never sees SQL or stack traces. |

### Try it with curl

```bash
TOKEN=$(curl -s -X POST localhost:3000/api/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"planner@plant.test","password":"demo1234"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).data.accessToken')

# list
curl -s "localhost:3000/api/orders?status=pending&sortBy=dueDate&limit=5" -H "Authorization: Bearer $TOKEN"

# create
curl -s -X POST localhost:3000/api/orders -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"productName":"Gearbox housing GH-3","quantity":40,"dueDate":"2027-01-15"}'

# update the status, then edit the details
curl -s -X PATCH localhost:3000/api/orders/1 -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"status":"in_progress","version":1}'
curl -s -X PATCH localhost:3000/api/orders/1 -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"quantity":60,"version":2}'
```

## The priority score

The brief's optional "AI-driven feature" is a **priority score from 0 to 100**. It is rule-based and fully explainable: every order shows the reasons behind its number.

```
urgency = 1                      if due today or overdue
        = max(0, 1 − days / 30)  otherwise          (nothing due in 30+ days is urgent)
volume  = min(1, log10(quantity) / 4)               (10,000 units or more counts as full volume)

score   = round(65 × urgency) + round(35 × volume)
band    = High ≥ 70 · Medium ≥ 40 · Low below 40     (completed, rejected and cancelled orders have no score)
```

Example: 2,500 units due in 14 days → urgency 53% → **+35**, volume 85% → **+30**, score **65 (Medium)**.

Why this shape: deadlines matter more than size (65/35); the log scale stops one huge order from swamping everything; urgency is a straight line over 30 days so planners can predict the score. The function lives in `shared/priority.ts` and runs in the browser (live preview in the form) and on the server. For sorting, the same formula is written in SQL (`order.repository.ts`), and a test checks that the SQL order matches the TypeScript scores exactly.

A trained model could replace the formula later behind the same `priority` field, using real signals such as machine load, material availability and customer tier. The rule-based version gives a baseline to measure that model against.

## Security

- **Authentication:** JWT, HS256, 1-hour expiry, issuer and audience checked, algorithm pinned (an unsigned `alg: none` token is rejected). The API refuses to start in production without a secret of at least 32 characters.
- **Authorisation:** every order route requires a token; writes require `planner` or `manager`, and delete requires `manager`. The role is checked on the server for every request.
- **Passwords:** bcrypt with cost 12. An unknown email is still compared against a decoy hash, so a failed sign-in takes the same time whether or not the email exists, and both failures return the same message.
- **Brute force:** 10 sign-in attempts per IP per 15 minutes (`trust proxy` is set so Vercel's real client IP is used).
- **Input:** strict Zod schemas (unknown fields rejected), 10 kB body limit, every SQL value bound as a parameter, `LIKE` wildcards in searches escaped, sort columns taken from a whitelist.
- **Headers:** `helmet` defaults, `X-Powered-By` removed, CORS off unless origins are configured.
- **Errors:** one handler; unexpected errors are logged and answered with a generic message.
- **Session storage (trade-off):** the dashboard keeps the token in `sessionStorage`, which is cleared when the tab closes. An `httpOnly` cookie would hide the token from scripts but needs CSRF protection; with a one-hour token, strict input handling and no third-party scripts, this is a reasonable trade-off for now and is listed as an improvement below.

## Technical choices

| Choice | Why | Alternatives considered |
|---|---|---|
| **PostgreSQL** | Vercel functions have no persistent disk, so a SQLite file would be lost between invocations. Postgres has free hosted tiers, real `DATE` types, `CHECK` constraints, transactions and row-level compare-and-set, all used here. | SQLite (the brief's suggestion) does not survive serverless; MongoDB lacks the relational constraints an ERP needs. |
| **PGlite** for local development and tests | Real PostgreSQL compiled to WebAssembly: reviewers run the project with no database install, and tests run the same SQL as production. CI also runs the suite against a real PostgreSQL 17 server. | Docker Postgres (extra setup for reviewers), SQLite in tests (different SQL dialect). |
| **`pg` + repository layer, no ORM** | The schema is small, the priority sort and the compare-and-set update are clearer as SQL, and every statement is visible and parameterised in one file per module. | Prisma or Drizzle: useful at a larger scale, but more weight than three tables need. |
| **Zod schemas in `shared/`** | One definition gives the form and the API the same rules and the same messages, and TypeScript types come from it. | Separate validation on each side drifts apart. |
| **Module pattern** | Each feature keeps its routes, controller, service, validation and repository together, so features grow and split independently. | Layer-first folders scatter one feature across the tree. |
| **Express 5** | Forwards errors from `async` handlers to the error middleware, so no `catchAsync` wrapper is needed. | Express 4 + wrapper; Fastify (faster, but the brief recommends Express). |
| **Jest** | The test framework the brief names, and the most widely known in the JavaScript ecosystem. One config with two projects: `server` (Node) for the API and the shared rules, and `client` (jsdom) for components, stores and the HTTP client. ts-jest compiles the TypeScript, and a short transformer (`client/test/vue-transform.cjs`) compiles `.vue` files with Vue's own SFC compiler, the same one Vite uses. | Mocha (needs separate assertion and mocking libraries); Vitest (Jest-compatible and quicker to set up next to Vite, but Jest is the brief's named choice). |
| **Vue Test Utils** | The official library for mounting Vue components in tests; the brief names it for the frontend test. | Testing Library for Vue (a thin layer over Vue Test Utils). |
| **Supertest** | Tests the real Express app through HTTP without opening a port. | Calling controllers directly skips middleware, which is where auth and validation live. |
| **Pinia** | The official Vue 3 store; typed, small and simpler than Vuex. | Vuex 4 (maintenance mode). |
| **No UI framework** | One page with a specific approved design; hand-written CSS with tokens keeps the bundle small (78 kB gzipped JS) and exactly on-design. The same tokens drive the light and dark themes. A small focus-trap helper gives drawers and dialogs Escape handling and focus return. | shadcn-vue or Vuetify: useful for many screens, but they would fight the custom design. |
| **No router** | Two screens (sign-in and dashboard), chosen by session state. | `vue-router` adds weight without a second page to route to. |
| **bcryptjs** | Pure JavaScript, so it runs on serverless with no native build step. | `bcrypt` (native addon) or argon2. |
| **One repository for frontend and backend** | This task is one feature built by one person, so a single repository is the simpler fit. Reviewers clone once and run one `npm install` and one `npm run dev`. The dashboard and the API import the same validation rules, statuses and priority formula from `shared/`, and a change to the API and the matching dashboard change land in the same commit and the same CI run. | Separate frontend and backend repositories work just as well and suit a larger team that releases each half on its own schedule. The split is straightforward here: `client/` and `server/` meet only through the HTTP API and `shared/`, which would become a small versioned package. |
| **One Vercel project** | Frontend and API deploy together from one repository, share one origin (no CORS) and one set of types. | Separate frontend and backend hosts (Vercel + Render). |

## Testing strategy

**106 tests**, written with **Jest**: **Supertest** drives the API over HTTP and **Vue Test Utils** mounts the components. They run on every push by GitHub Actions (`.github/workflows/ci.yml`).

| Level | What | Files | Count |
|---|---|---|---|
| Unit: shared rules | Validation messages and limits, the seven-status life cycle and which moves need a reason, the update schema, list filters and defaults, date helpers, priority formula examples and edge cases | `shared/*.test.ts` | 28 |
| Integration: API | The real Express app through HTTP (Supertest) against real PostgreSQL SQL: sign-in, every rejected-token case, roles, validation, pagination, filters, literal `%` in search, priority sort in SQL vs TypeScript, view filters, the life cycle through quality check, required reasons, `INVALID_TRANSITION`, `VERSION_CONFLICT`, two simultaneous writers (exactly one wins), edits with change history, `ORDER_LOCKED`, soft delete and who may delete, summary figures, the change marker for live updates, configuration checks, 404s, security headers | `server/test/*.test.ts` | 50 |
| Component: UI | Table columns, row actions per status, edit and delete buttons per role, read-only users, `aria-sort`, empty states; form validation, numeric and date inputs, live priority preview, edit sends only changed fields; reason and delete confirmation; HTTP client envelope, 401 sign-out and network errors; the store message when a status change takes an order out of the current view; live updates reload only when something changed; board columns, card Edit and Delete rules, and the phone's one-column tabs | `client/test/*.test.ts` | 28 |

Principles:
- **Test behaviour through the public surface.** API tests send HTTP requests and read responses, so middleware, validation, SQL and error mapping are all exercised together.
- **Real database, not mocks.** Mocked SQL would not catch a wrong constraint, a bad index or a date that shifts a day. Tests use in-memory PGlite (fast, isolated); CI also runs the API suite on PostgreSQL 17.
- **Deterministic time.** "Today" is pinned in tests, so due-date rules never depend on when the suite runs.
- **Concurrency is tested at the point where it is enforced.** The compare-and-set test fires two identical updates at once and asserts that exactly one succeeds and one history row is written.

Run them with `npm test`, or one project at a time with `npm run test:server` / `npm run test:client`. The scripts start Jest with Node's `--experimental-vm-modules` flag, because the in-memory PGlite database loads Node's built-in modules with dynamic `import()`; the test files themselves are compiled to CommonJS and use no experimental Jest features.

Not yet automated: end-to-end browser tests (the flows were checked by scripted clicks in headless Chrome during development; Playwright would make that repeatable) and load tests (k6 against the list endpoint with 100k+ orders).

## Scalability and the path to microservices

### What is already in place

- **The database does the heavy work.** Filtering, search, sorting (including the priority score) and pagination run in SQL. The browser only ever receives one page.
- **The board is bounded too.** It loads at most 100 orders, highest priority first, and its footer says how many of the total it shows, so a large backlog never floods the browser.
- **Indexes match the queries:** `(status, due_date)`, `(created_at DESC, id DESC)` and `order_events(order_id, at)`.
- **The API holds no state.** Sessions live in the JWT, so any instance can serve any request. On Vercel, instances scale out automatically.
- **Connections are bounded.** Each instance's pool is capped (3 on serverless), and the docs recommend a pooler (Neon/Supabase pooled endpoint or RDS Proxy).
- **Correct under concurrency.** Optimistic locking means simultaneous edits never overwrite each other, without holding locks.
- **The audit table is an event log.** `order_events` records every change in the same transaction as the change itself, which the service split below can build on.

### Next steps as volume grows (thousands → millions of orders)

1. **Keyset pagination** (`WHERE (due_date, id) > (…)`) instead of `OFFSET` for deep pages, and an estimated or cached total count.
2. **Board paging per column.** Load each status column separately, with "load more" at the bottom, once a single column can hold more than 100 orders.
3. **Priority at scale.** The score depends on today's date, so it cannot be indexed directly. Options: store a `priority_score` column refreshed by a nightly job and on every write, or keep sorting open orders only (closed orders sink, and open orders stay a small share of the table).
4. **Full-text search** with a `pg_trgm` index on `product_name` and `order_no` once `ILIKE` scans become slow.
5. **Caching.** The summary endpoint is read far more than orders change: cache it in Redis for a few seconds and clear it on writes. Add `ETag` headers for conditional GETs.
6. **Read replicas** for list and summary queries; writes stay on the primary.
7. **Partition `order_events` by month** and archive old completed orders.
8. **Shared rate-limit store** (Redis) once more than one long-lived instance runs, since the in-memory limiter is per instance.
9. **Observability:** structured JSON logs with a request id, metrics (latency, error rate, 409 rate), tracing with OpenTelemetry.

### Splitting into services

This is a plan, not something built in this project. Today the project is one API with one database. Its modules (`Auth`, `User`, `Order`) already match the services below, so each one can move out on its own, without a rewrite. A service can stay in this repository or move to its own; separate services do not require separate repositories.

```mermaid
flowchart TB
  App["Dashboard"] --> GW["Entry point<br/>sends each request to the right service"]
  GW --> AuthS["<b>Auth service</b><br/>today: the Auth and User modules"]
  GW --> OrderS["<b>Orders service</b><br/>today: the Order module"]
  AuthS --> UDB[("Users database")]
  OrderS --> ODB[("Orders database")]
```

- **Each service owns its data.** The Orders service owns `orders` and `order_events`; the Auth service owns `users`. Neither reads the other's tables.
- **Sign-in stays the same for the dashboard.** The Auth service issues the token, and the Orders service checks it without calling the Auth service on every request.
- **New features plug in later.** If the plant adds scheduling, stock or late-order alerts, the Orders service can publish "order created" and "status changed" messages for them. The `order_events` table already records every one of these changes.
- **One step at a time.** Put the entry point in front of the current API, move Auth out first (it is the simplest), then Orders.

### Known improvements

- `httpOnly` cookie session with CSRF protection and refresh-token rotation.
- An admin view to restore soft-deleted orders.
- Push updates instead of polling (Server-Sent Events or WebSockets) if the API moves to a long-running server.
- Playwright end-to-end tests and an accessibility audit with axe in CI.

## Assumptions

- **One plant, one time zone.** `PLANT_TIME_ZONE` decides "today", so "overdue" means the same thing for everyone regardless of their browser.
- **Order ID** is a readable number assigned by the server (`PO-2026-0001`), unique and never reused. The database id stays internal.
- **"Toggle status"** is read as a production life cycle rather than a free toggle: Pending → In progress → Quality check → Completed. Work can be put on hold and resumed, sent back from quality check for rework, rejected (when pending, or when it fails quality check) or cancelled (when pending, in progress or on hold). Completed reopens to In progress; rejected and cancelled can be restored to Pending. Skipping steps, such as Pending straight to Completed, is not allowed.
- **Reject and cancel need a reason**, recorded in the history, because someone will later ask why.
- **A new order** cannot be due in the past, but an existing order can become overdue. Overdue is shown, never blocked.
- **Quantity** is whole units from 1 to 1,000,000. Product names are 2–120 characters, trimmed.
- **Delete is a soft delete, for managers only,** and only for orders that never went into production or were stopped (pending, rejected, cancelled). The order disappears from every list and count; its history stays for audit. Work that started should be cancelled, not deleted.
- **Only open orders can be edited.** Closed orders are locked until reopened, so a finished record cannot change silently.
- **Roles:** manager, planner and viewer. Planner and manager can create, edit and change status; only the manager can delete.
- **One repository** holds the frontend and the backend because the task is small; separate repositories are an equally valid layout, and [Technical choices](#technical-choices) explains how this one would split.
- **Demo accounts** are seeded for review. In a real deployment, users would come from the company's identity provider.
- **The priority score is a heuristic**, not a trained model. It is labelled as a score with its reasons, never as a prediction.

## For non-technical stakeholders

Most factories track orders in spreadsheets, emails and whiteboards. Every morning, someone has to work out which orders are late, which one to make next, and who changed what. This dashboard does that work for them.

- **One list for everyone.** All orders are in one place, and everyone sees the same thing.
- **Mistakes are stopped at the door.** A new order with a quantity of zero or less, or a due date in the past, is rejected straight away.
- **The most urgent order is at the top.** Each order gets a score from how soon it is due and how big it is, and the screen shows why.
- **Late orders stand out.** An order is marked late as soon as its due date passes.
- **Every change is recorded.** Each status change shows who made it and when.

The manager starts the day with the full picture instead of building it by hand, and can spend that time on decisions only a person can make.

This is the first step toward SuDu AI's goal of automating 80% of routine work. The checking, sorting and record-keeping are already done by the system. Later, the same order data can plan machine time, order materials and send late-order alerts, with no one typing it in again.

---

## AI Usage Log

**Tool:** Claude Code (Anthropic), an AI coding assistant working in my editor and terminal on this repository.

**How I used it:** I defined each feature, its constraints and the quality bar, and reviewed every result. The assistant wrote code and documents and ran the typecheck, the tests, the build and browser checks; I accepted, corrected or rejected each change. For each feature, the table gives the prompt, the relevant output the assistant produced, and how I used or changed it. The full responses were code and document changes in this repository, so the final version of every output is in the source and its git history.

| Feature | Prompt | Relevant AI output | How I used or changed it |
|---|---|---|---|
| Scope and plan | "Read the pre-task brief and produce a plan that covers every required and optional item. Build a clickable prototype of the dashboard first so we can agree on the screens and the user flows before writing production code." | A plan that mapped every required and optional brief item to a deliverable, and a clickable single-file HTML prototype of the dashboard: order table, create form, status actions, board and overview. | Agreed scope and flows on the prototype; its rules became the specification. |
| Visual design | "Design the dashboard for a manufacturing ERP: a clean, professional interface with no gradients, glows or decorative effects. Use colour only to carry meaning, such as order status and lateness, and reserve the accent colour for primary actions." | Several design directions as prototype variants (light, dark, flat and glossy) and a set of colour, type and spacing tokens. | Chose the final direction after several iterations; implemented with design tokens in `client/src/styles/main.css`. |
| Stack and hosting | "Use Vue 3 with Pinia for the frontend, Node.js with Express for the API and PostgreSQL for the database. Structure it as one repository that deploys to Vercel as a single project, with the database on a hosted provider such as Neon, Supabase or Amazon RDS." | A first proposal with SQLite, then the single-repository layout (`client/`, `server/`, `shared/`, `api/`) deployed as one Vercel project with PostgreSQL. | Replaced the initial SQLite proposal with PostgreSQL, since a file database does not persist on serverless hosting. |
| Engineering standards | "Write production-quality code: clean, typed and consistent, with validation on every input, no leaked internal errors, secure authentication and role-based authorisation." | Strict TypeScript settings, a request-validation middleware on every route, a global error handler that never returns internal errors, and security headers. | Applied as acceptance criteria to every later feature. |
| Backend structure | "Restructure the backend into a feature-module layout. Under `src/app/modules/`, give each feature (Auth, User, Order, Health) its own folder with `<feature>.routes.ts`, `.controller.ts`, `.service.ts`, `.validation.ts`, `.constant.ts`, `.interface.ts` and `.repository.ts`, creating only the files the feature needs. Routes only wire middleware to controllers. Controllers read the request and send the `{ success, message, meta, data }` envelope. Services hold the business rules. Repositories hold all SQL. Cross-cutting code lives beside the modules: `middlewares/` (auth, request validation, not found, global error handler), `errors/` (ApiError), and `routes/index.ts`, which mounts every module under `/api/v1`." | The module folders and shared middleware described in the prompt, with routes, controllers, services and repositories split per feature. | Rebuilt in that structure; SQL kept in repositories, business rules in services. |
| Database schema | "Design a normalised PostgreSQL schema for users, orders and an order history table. Use DATE for calendar dates and TIMESTAMPTZ for moments, enforce rules with CHECK constraints, add the indexes the list and summary queries need, and manage changes with versioned migrations." | Versioned migrations for `users`, `orders` and `order_events` with CHECK constraints and indexes (`server/src/database/migrations.ts`), and seed data. | Confirmed real DATE columns and named PostgreSQL error codes instead of raw numeric codes. |
| REST API | "Implement GET and POST /api/orders and PATCH /api/orders/:id with pagination, search, filtering and sorting, request validation and consistent error responses with correct HTTP status codes." | The order routes, controller, service and repository: a list query with paging, search, status and view filters and sorting, and error codes mapped to HTTP statuses. | Reviewed the endpoints and error codes; covered by API tests. |
| Authentication | "Add JWT authentication with viewer, planner and manager roles. Hash passwords with bcrypt, rate-limit sign-in, check issuer, audience and expiry, and enforce every role on the server." | The Auth module (sign-in and `/me`), JWT signing and verification, bcrypt hashing, a sign-in rate limit and the `auth(roles)` middleware. | Checked the token edge cases (expired, wrong audience, unsigned) in tests. |
| Priority score | "Add an explainable priority score from 0 to 100 that combines how soon an order is due with its size. Show the reasons behind each score, and keep the sort order in SQL identical to the TypeScript formula." | `shared/priority.ts` (urgency and volume points, each with a reason) and the matching SQL expression used for sorting. | Kept rule-based and transparent; a test asserts SQL and TypeScript agree. |
| Order life cycle | "Extend the status model to reflect real production: pending, in progress, on hold, quality check, completed, rejected and cancelled. Define the allowed transitions once and share them between API and UI, and require a reason to reject or cancel." | The status list, the transition map and the reason rules in `shared/orders.ts`, migration 002, and status buttons for each status. | Defined in `shared/orders.ts`; migration 002 widens the database constraint. |
| Edit and delete | "Allow orders to be edited and deleted. Use optimistic locking for edits, lock closed orders, record every change in the history, and restrict deletion to managers as a soft delete that keeps the audit trail." | An edit endpoint with a version check, the `ORDER_LOCKED` rule, a manager-only soft delete, a history row for each change, and Edit and Delete buttons. | Added PATCH edits, `ORDER_LOCKED`, manager-only soft delete, and Edit and Delete on each table row and board card. |
| Dashboard UI | "Match the approved design: an overview with KPIs, a 14-day due chart and a status breakdown, a sortable and filterable order table with a board view, and drawers for creating, editing and viewing orders." | Vue components for the overview, chart, status breakdown, table, board, form and detail drawers, confirm dialog and search box, and the Pinia stores. | Verified in a browser at desktop and phone widths. |
| Overlay visibility | "Drawers and dialogs do not stand out from the page. Give them a raised surface, a visible edge and a stronger backdrop." | New surface, edge and backdrop tokens for drawers and dialogs. | Fixed with dedicated surface and backdrop tokens. |
| Themes | "Add a light theme modelled on the SuDu operations screens and make it the default. Keep dark mode as an option, softened for readability, with the user's choice remembered." | A light token set, a softened dark set, a theme switch and the saved preference. | Both themes share one set of tokens; checked for contrast. |
| Chart readability | "Improve the 14-day chart: use the full card height, place each count directly above its bar, add guide lines and separate the overdue column." | A revised chart: full-height bars, a count above each bar, guide lines and a separate overdue column. | Re-checked in both themes. |
| Sign-in experience | "Make the demo accounts the most visible part of the sign-in page: large buttons that sign in with one click and state what each role can do." | A rebuilt sign-in page with one-click demo account buttons and a line on what each role can do. | One-click sign-in for manager, planner and viewer. |
| Testing and CI | "Write the tests with Jest: backend integration tests with Supertest against a real PostgreSQL database, unit tests for the shared rules, and component tests with Vue Test Utils for the main UI. Add a GitHub Actions workflow that runs the typecheck, tests and build, including the API suite on PostgreSQL 17." | A Jest config with server and client projects, test files for the shared rules, the API and the UI, and the GitHub Actions workflow `.github/workflows/ci.yml`. | 106 tests; CI on every push. |
| Documentation | "Write the README: setup, configuration, deployment, architecture, data model, API reference, testing strategy, scalability and the path to microservices, assumptions, a summary for non-technical stakeholders, and this log." | Drafts of each README section. | Edited each section for accuracy; the result is this file. |
