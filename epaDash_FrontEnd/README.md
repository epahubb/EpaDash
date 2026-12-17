# EpaDash Frontend Monorepo

Modular React + Vite monorepo for the four EpaDash user-facing web applications:

| Application | Package | Dev Port | Purpose |
|---|---|---|---|
| **Customer Application** | `@epadash/customer` | `3001` | Discovery, catalogue, guest cart, checkout, orders, tracking & account |
| **Rider Application** | `@epadash/rider` | `3002` | Availability, assigned deliveries, navigation hand-off, earnings & profile |
| **Business Client Portal** | `@epadash/business` | `3003` | Business overview, products, inventory, incoming orders, analytics & settings |
| **Administrator Dashboard** | `@epadash/admin` | `3004` | Platform oversight across users, businesses, riders, orders, payments & reports |

---

## 1. Prerequisites

- **Node.js**: `>= 18.0.0` (Node 20 LTS or 22 LTS recommended)
- **pnpm**: `>= 9.0.0` (`npm install -g pnpm` or `corepack enable`)
- **Git**: For repository version control

Verify installed versions:

```bash
node -v
pnpm -v
```

---

## 2. Quick Start Setup

### Step 1 — Navigate to the frontend root

```bash
cd epaDash_FrontEnd
```

### Step 2 — Install workspace dependencies

```bash
pnpm install
```

### Step 3 — Configure environment variables

Each application reads its own environment file (`apps/<app>/.env`). Copy `.env.example` to `.env` in each application directory (or only the app you are running):

```bash
cp apps/customer/.env.example apps/customer/.env
cp apps/rider/.env.example apps/rider/.env
cp apps/business/.env.example apps/business/.env
cp apps/admin/.env.example apps/admin/.env
```

On Windows PowerShell:

```powershell
foreach ($app in "customer","rider","business","admin") {
  Copy-Item "apps/$app/.env.example" "apps/$app/.env" -Force
}
```

#### Environment Variables

| Variable | Example Value | Description |
|---|---|---|
| `VITE_API_BASE_URL` | `http://localhost:8000/api/v1` | Backend REST API base URL (required) |
| `VITE_SOCKET_URL` | `http://localhost:8000` | Socket.IO server origin |
| `VITE_APP_ENV` | `development` | One of `development`, `staging`, `production`, `test` |
| `VITE_MAP_PUBLIC_KEY` | `""` | Optional restricted browser map-provider public key |

> **Security rule:** Never place private API keys, signing secrets, or database credentials in `VITE_*` variables. Startup validation (`@epadash/config`) prevents production builds from targeting `localhost`.

### Step 4 — Start the local test backend (optional, for local API testing)

```bash
pnpm run start:backend
```

This starts the mock/test HTTP server on `http://localhost:8000`.

### Step 5 — Run the applications

Run individual apps:

```bash
pnpm dev:customer   # http://localhost:3001
pnpm dev:rider      # http://localhost:3002
pnpm dev:business   # http://localhost:3003 (alias: pnpm dev:merchant)
pnpm dev:admin      # http://localhost:3004
```

Or launch all apps concurrently via Turborepo:

```bash
pnpm dev
```

---

## 3. Monorepo & Folder Structure

```text
epaDash_FrontEnd/
├── apps/
│   ├── customer/               # Customer Application (port 3001)
│   ├── rider/                  # Rider Application (port 3002)
│   ├── business/               # Business Client Portal (port 3003)
│   └── admin/                  # Administrator Dashboard (port 3004)
├── packages/
│   ├── ui/                     # @epadash/ui — reusable domain-neutral UI primitives & composites
│   ├── api-client/             # @epadash/api-client — Axios instance, interceptors, endpoints, query keys
│   ├── auth/                   # @epadash/auth — in-memory token manager, auth store, route guards
│   ├── types/                  # @epadash/types — shared domain contracts & status/role constants
│   ├── validation/             # @epadash/validation — Zod schemas, form helpers & redirect validation
│   ├── hooks/                  # @epadash/hooks — domain-neutral hooks (debounce, online status, socket)
│   ├── config/                 # @epadash/config — env validation, constants, Tailwind preset
│   ├── design-tokens/          # @epadash/design-tokens — CSS variables, typography, palette & global CSS
│   └── shared/                 # @epadash/shared — unified compatibility facade, layouts & UI stores
├── e2e/                        # Playwright cross-application E2E config
├── docs/                       # Architecture decisions & route inventory
├── scripts/                    # API verification scripts
├── .github/workflows/          # CI workflow definitions
├── package.json
├── pnpm-workspace.yaml
├── turbo.json
├── tsconfig.base.json
├── eslint.config.js
└── vitest.config.js
```

### Standard Application Structure (`apps/<app>/src/`)

```text
src/
├── app/            # QueryClient setup & root AppProviders (Query, Auth, ErrorBoundary, Toasts)
├── routes/         # Declarative React Router configuration (public, guest-only, protected, 403, *)
├── layouts/        # App shells (CustomerLayout, CheckoutLayout, RiderLayout, BusinessLayout, AdminLayout)
├── features/       # Domain-grouped feature modules
├── components/     # App-specific composite components
├── hooks/          # App-specific hooks
├── lib/            # Env validation & app constants
├── pages/          # Route page views
├── styles/         # App stylesheets & Tailwind entry
├── test/           # Vitest setup
└── main.jsx
```

---

## 4. Available Workspace Scripts

| Command | Description |
|---|---|
| `pnpm lint` | Run ESLint across all apps and packages |
| `pnpm typecheck` | Run TypeScript typechecking (`tsc --noEmit`) across all apps |
| `pnpm test` | Run Vitest unit & component tests |
| `pnpm build` | Build all apps via Turborepo (`pnpm build:all` also available) |
| `pnpm build:customer` | Production build for Customer App |
| `pnpm build:rider` | Production build for Rider App |
| `pnpm build:business` | Production build for Business Client Portal |
| `pnpm build:admin` | Production build for Administrator Dashboard |
| `pnpm test:api` | Run automated API client communication verification against `test-server.js` |

---

## 5. Additional Documentation

- [Architecture Decisions & Security Boundaries](./docs/architecture-decisions.md)
- [Application Route Inventory](./docs/route-inventory.md)
- [End-to-End Test Setup](./e2e/README.md)

