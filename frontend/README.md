# Sedar Soaps frontend

A responsive React storefront and administrator workspace for the existing Spring Boot API. Source stays in `frontend/`; Maven and Java source remain at the repository root.

## Run locally

Requires Node.js 20.19+ or 22.12+ (Node 24 also works).

1. Start the existing Spring Boot application with its database and email environment variables. Its configured port is **9091**.
2. In another terminal:

   ```powershell
   cd frontend
   npm.cmd install
   npm.cmd run dev
   ```

3. Open **http://127.0.0.1:5173**. On Windows, `npm.cmd` avoids PowerShell's restrictions on running `npm.ps1`. Other shells can use `npm`.

The Vite development and preview servers proxy `/api` and `/uploads` to `http://localhost:9091`, so local use does not require changes to Spring Security or CORS. The backend's existing development seeder supplies Sedar soap products and demo accounts. The frontend inserts no catalog data. An empty database produces empty states; an unavailable backend produces retryable errors.

Optional: copy `.env.example` to `.env.local` to change the API proxy target or display currency. Prices default to **BHD**, since the current address model uses Bahrain house/road/block fields. The backend does not return a currency; set `VITE_CURRENCY` if the store uses another currency. Restart Vite after environment changes.

The development frontend base URL defaults to `http://127.0.0.1:5173`, so password reset emails point to `/reset-password?token=…` and Stripe returns to the same browser origin. For another environment, set `APP_FRONTEND_BASE_URL` to its frontend URL and `APP_BACKEND_BASE_URL` to its public backend URL. Verification emails currently point directly to the backend verification endpoint. The frontend also provides `/verify-email` for entering a token manually.

## Included screens

- Discover and catalog: search, categories, backend sorting, pagination, stock availability.
- Product details: image gallery, quantity selection, reviews, add to bag.
- Account registration, JWT sign-in, email verification/resending, password recovery/reset.
- Shopping bag: change quantities, remove items, clear bag with confirmation.
- Checkout: create/update delivery address, review items, cash on delivery or Stripe test Checkout.
- Order history and detail: delivery address snapshot, payment status, tracking, eligible cancellation, payment setup recovery.
- Account: profile, photo upload, delivery address, password change, edit/delete own reviews.
- Admin: overview, product CRUD/availability, image upload/primary/delete, category CRUD, valid order transitions, user activation, payments, searchable activity logs.
- Responsive navigation and a session notification tray with live order updates.

Create your first category and products using an existing verified **ADMIN** account. Registration creates customer accounts; the frontend does not offer role escalation. Authorization is enforced by the backend in addition to frontend route guards.

For card testing, follow the [Stripe setup guide](../docs/stripe-testing.md). Card entry is hosted by Stripe; credentials stay on the backend. The shop keeps BHD prices and explicitly displays the USD demo amount used for test payments. Keep `VITE_CURRENCY=BHD` with this backend. Missing Stripe credentials disable card testing while keeping cash on delivery available.

## API and session behavior

- API requests send `Authorization: Bearer …`. The token and user profile are kept in `sessionStorage` for the current browser tab, cleared on sign-out, and validated by `/api/users/me` when the frontend loads. The token is never placed in a URL.
- Order updates use streaming `fetch` with a bearer header because browser `EventSource` cannot set it. The parser supports split chunks and multiline events. Disconnects reconnect with backoff; navigation within the app keeps the shared stream. Sign-out stops it. The tray retains up to 30 updates in memory for the visit; backend SSE does not provide notification history or replay.
- A received `order-status` event refreshes customer order data. The order detail also provides a manual refresh, including when notifications reconnect.
- Checkout and payment creation are separate backend operations. After order creation succeeds, payment failure opens the saved order with a payment setup retry. The retry does not create another order.
- Review eligibility and stock rules are enforced by the API; backend validation messages are shown on screen.
- Password changes invalidate existing JWTs in the backend, so the frontend signs out after a successful change.

## Checks

```powershell
npm.cmd test
npm.cmd run build
npx.cmd playwright install chromium
npm.cmd run test:e2e
```

Unit tests cover the HTTP adapter, upload headers, session expiry, error handling, and authenticated SSE decoding. Browser tests use API fixtures matching the Java DTOs and verify store, customer, and admin workflows; they do not verify a live database or email provider. Screenshots and failure traces are written to ignored `test-results/`.

## Production

```powershell
npm.cmd run build
npm.cmd run preview
```

Preview serves the production build on **http://127.0.0.1:4173** with the same API proxy for local checks. For production, serve `dist/` with an SPA fallback to `index.html`, proxy `/api` and `/uploads` to Spring Boot, and disable buffering and short timeouts for `/api/notifications/orders`. The Vite development server is not a production server.

If frontend and API use different origins, set `VITE_API_ORIGIN` at build time and configure an explicit matching CORS policy on the backend, including bearer and multipart requests. Do not put secrets in `VITE_*` variables: they are public browser configuration. Google Fonts are optional visual enhancements; local fallback fonts keep the store usable when they are unavailable.
