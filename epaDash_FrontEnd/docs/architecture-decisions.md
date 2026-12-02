# EpaDash Frontend — Architecture Decisions & Package Ownership

## 1. Dependency Direction

```text
apps/<app> (entry point, routes, layouts, features)
  └── packages/shared (compatibility facade + layouts + UI stores)
        ├── packages/ui (presentational primitives & composites)
        ├── packages/auth (in-memory session state & route guards)
        ├── packages/api-client (Axios client, interceptors, endpoints, query keys)
        ├── packages/hooks (domain-neutral hooks)
        ├── packages/validation (Zod schemas & redirect helpers)
        ├── packages/types (shared domain contracts & constants)
        ├── packages/config (env validation, constants, Tailwind preset)
        └── packages/design-tokens (CSS variables, palette, typography)
```

Rules:
- Shared packages must never import from `apps/`.
- Applications must never import another application's private modules.
- UI primitives (`@epadash/ui`) contain no business workflows or API calls.
- API modules (`@epadash/api-client`) contain no React components or route definitions.

## 2. State Ownership

| State Category | Owner | Rules |
|---|---|---|
| Server state | TanStack Query (`@tanstack/react-query`) | Query keys centralized in `@epadash/api-client`; invalidate on mutations |
| Session state | `@epadash/auth` (`useAuthStore` + `TokenManager`) | In-memory access token only; no token persistence in `localStorage`/`sessionStorage` |
| Shared client state | Zustand (`useUIStore`, `useNotificationStore`, `useCartStore`) | Transient UI & non-sensitive guest cart only |
| Form state | `react-hook-form` + `@hookform/resolvers/zod` | Validated via `@epadash/validation` schemas |
| URL state | React Router search params | Shareable search, filter, sort & pagination state |

## 3. Authentication & Security Boundaries

- Frontend route guards (`ProtectedRoute`, `GuestOnlyRoute`) control UX navigation only; the backend enforces authorization on every API endpoint.
- Access tokens are stored strictly in memory (`TokenManager`), while refresh tokens are expected via backend-issued `HttpOnly`, `Secure`, `SameSite` cookies (`withCredentials: true`).
- Redirect paths are validated with `isSafeRedirectPath` / `getSafeRedirectPath` to prevent open-redirect vulnerabilities.
- Client-side totals (cart/checkout) are estimates only; authoritative pricing, inventory, and payment states come from the backend.

