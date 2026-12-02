# Application Route Inventory

## Customer Application (`@epadash/customer` — Port 3001)
- **Guest-only (`AuthLayout`)**: `/login`, `/register`, `/forgot-password`
- **Public discovery (`CustomerLayout`)**: `/`, `/search`, `/businesses`, `/businesses/:id`, `/merchant/:id`, `/products/:id`, `/cart`
- **Protected (`customer`, `CustomerLayout`)**: `/orders`, `/orders/:id`, `/track/:id`, `/account`, `/profile`, `/settings`
- **Protected (`customer`, `CheckoutLayout`)**: `/checkout`
- **Error routes**: `/403`, `*`

## Rider Application (`@epadash/rider` — Port 3002)
- **Guest-only (`AuthLayout`)**: `/login`, `/register`
- **Protected (`rider`, `RiderLayout`)**: `/`, `/dashboard`, `/availability`, `/deliveries`, `/deliveries/:id`, `/delivery/:id`, `/earnings`, `/profile`
- **Error routes**: `/403`, `*`

## Business Client Portal (`@epadash/business` — Port 3003)
- **Guest-only (`AuthLayout`)**: `/login`, `/register`
- **Protected (`business_owner` | `business_staff` | `merchant`, `BusinessLayout`)**: `/`, `/dashboard`, `/products`, `/products/new`, `/products/:id/edit`, `/menu`, `/menu/new`, `/menu/:id/edit`, `/inventory`, `/orders`, `/orders/:id`, `/analytics`, `/reviews`, `/settings`, `/profile`
- **Error routes**: `/403`, `*`

## Administrator Dashboard (`@epadash/admin` — Port 3004)
- **Guest-only (`AuthLayout`)**: `/login`
- **Protected (`admin`, `AdminLayout`)**: `/`, `/dashboard`, `/users`, `/users/:id`, `/businesses`, `/businesses/:id`, `/merchants`, `/merchants/:id`, `/riders`, `/riders/:id`, `/orders`, `/orders/:id`, `/payments`, `/reports`, `/analytics`, `/settings`
- **Error routes**: `/403`, `*`

