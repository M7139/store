# Sedar Soaps: Stripe test payments

The store supports **cash on delivery** and **Stripe-hosted test Checkout**. Stripe is enabled when the backend receives both a test secret key and a webhook signing secret. It deliberately rejects live API keys. No Stripe publishable key or secret is needed in the frontend because card entry happens on Stripe's hosted page.

## Local setup

1. In your Stripe account, open its sandbox / test environment and get its **secret test key**, beginning with `sk_test_`. Keep it in your backend environment variables or your IntelliJ run configuration. Do not put it in frontend files or commit it.

2. Install the [Stripe CLI](https://docs.stripe.com/stripe-cli), authenticate it with your test account, and keep this listener running in a separate terminal:

   ```powershell
   stripe login
   stripe listen --events checkout.session.completed,checkout.session.async_payment_succeeded --forward-to http://localhost:9091/api/payments/stripe/webhook
   ```

   Copy the listener's `whsec_…` signing secret. The CLI secret is different from a Dashboard webhook secret; use the secret belonging to the listener forwarding these events.

3. If your database was created by an older version, run [`sql/stripe-payments.sql`](sql/stripe-payments.sql) against that existing PostgreSQL database before restarting. It adds the Stripe columns and updates any old cash-only enum constraint. A newly created database uses the updated entity schema directly.

4. Set these **backend** environment variables, then restart Spring Boot:

   ```powershell
   $env:STRIPE_SECRET_KEY = 'sk_test_your_test_secret'
   $env:STRIPE_WEBHOOK_SECRET = 'whsec_your_listener_secret'
   $env:APP_FRONTEND_BASE_URL = 'http://127.0.0.1:5173'
   $env:STRIPE_TEST_USD_PER_BHD = '2.65'
   .\mvnw.cmd spring-boot:run
   ```

   Keep your existing database, JWT, and email environment variables as well. If you run Spring Boot from IntelliJ, set the values in that run configuration instead of a separate terminal. Spring Boot does not automatically load a `.env` file.

5. Start the frontend in another terminal:

   ```powershell
   cd frontend
   npm.cmd run dev
   ```

6. Open **http://127.0.0.1:5173**, sign in, put a product in the bag, save a delivery address, select **Card · Stripe test**, and continue to Stripe.

   Keep the frontend origin identical to `APP_FRONTEND_BASE_URL`: `localhost` and `127.0.0.1` have different browser session storage. If you use `localhost` or a different frontend port, update the environment variable to match.

7. In Stripe Checkout, enter `4242 4242 4242 4242`, any future expiry date, and any three-digit CVC. You will return to the saved order; its payment should show **Paid** after the server checks Stripe. This is Stripe's documented [test Checkout flow](https://docs.stripe.com/checkout/fulfillment#test-your-event-handler-locally).

The existing development seeder already creates `admin@sedar.com` and `customer@sedar.com`, with the credentials defined in `DataSeeder.java`, and seeds Sedar soap categories and products. Existing accounts are not overwritten. The seeder runs only with the `dev` profile.

## Currency for this test integration

Catalog and order totals remain **BHD**. BHD is absent from Stripe's current [supported presentment currencies](https://docs.stripe.com/currencies), so this implementation runs the test charge in **USD**. It uses an explicitly displayed, configurable **demonstration rate** of **1 BHD = 2.65 USD**, not a live exchange-rate feed or a production currency-conversion service.

The server computes the USD quote from the saved order total and rounds half up to USD cents. For example, **BHD 2.500 → USD 6.63**. The quote is stored on the payment and reused on retries, even if the demo rate is subsequently changed. Stripe's hosted page and the order payment panel display the USD test amount. The frontend currency display should remain BHD for this backend; changing `VITE_CURRENCY` alone does not change or convert backend prices.

The test payment must be at least USD 0.50 and at most USD 999,999.99. Very small orders can still use cash on delivery. Your Stripe account and selected card may impose further limits.

## Behavior to test

- **Happy path:** pay using the test card; confirm the payment shows `PAID` in the customer order and admin payment ledger. An admin can then confirm, process, ship and deliver the order.
- **Close Checkout:** use Stripe's back link. The order is preserved with an unpaid payment. Use **Resume Stripe test checkout** to resume the same session; checkout does not create another order.
- **Decline:** use Stripe's test decline card `4000 0000 0000 0002`. Stripe should show an error and the store must not mark the payment paid. See [Stripe's testing reference](https://docs.stripe.com/testing#declined-payments).
- **Expired session:** retry from the order page; an expired provider session is replaced with a new attempt using the original saved quote.
- **Payment setup failure:** the created order remains accessible. Retry payment from that order, rather than placing another order.
- **Webhook delay:** click **Check payment status** on the saved order to reconcile directly with Stripe. A `?stripe=success` URL alone does not prove payment; the server always checks the provider.
- **Cancel an unpaid order:** the open Stripe session is expired before cancellation commits and stock is returned.
- **Cancel a paid pending/confirmed order:** the test payment is refunded and shown as `REFUNDED`; stock is returned. If Stripe is unavailable or the test refund is still pending, cancellation fails and can be retried. Once processing begins, the existing order cancellation rules still apply.
- **Duplicate webhooks:** a repeated completion event does not charge again, restore stock, or apply payment twice. Provider state, expected quote, currency, session ID, order reference, and test mode are checked while holding the same order lock used by checkout and cancellation.

## API endpoints

| Method | Path | Authentication |
| --- | --- | --- |
| GET | `/api/payments/options` | Public; configuration availability, demo rate, and currency only |
| POST | `/api/payments/orders/{orderId}/stripe/checkout` | Bearer JWT; order owner |
| POST | `/api/payments/orders/{orderId}/stripe/refresh` | Bearer JWT; order owner |
| POST | `/api/payments/stripe/webhook` | Raw body verified using `Stripe-Signature`; no JWT |

The existing `POST /api/payments/orders/{orderId}` endpoint continues to create cash payments. It rejects attempts to manufacture a Stripe payment through that endpoint.

## Database and verification

The development profile uses Hibernate `ddl-auto=update`, which adds nullable Stripe columns to `payments` when the backend restarts. For environments managed with migrations, add equivalent nullable columns before running this version: `stripe_session_id` (unique varchar), `stripe_amount_minor` (bigint), `stripe_currency` (varchar(3)), and `stripe_attempt` (integer). PostgreSQL may also have a Hibernate-generated `payment_method` check constraint that needs to allow the new `STRIPE` enum value; confirm its definition if using a database created by an older version.

```powershell
.\mvnw.cmd test
cd frontend
npm.cmd test
npm.cmd run test:e2e
npm.cmd run build
```

Backend tests verify signatures, duplicate events, ownership, provider amounts, retries, confirmation/delivery rules and refund/expiration behavior. Browser tests mock Stripe and backend responses; they do not make actual requests to your Stripe account. Complete the sandbox checkout above to verify account credentials, webhook forwarding and database persistence together.

This integration is test-only. Abandoned orders continue reserving stock until cancelled under the existing store workflow. Refunds initiated outside this app in the Stripe Dashboard are not synchronized automatically by the two Checkout event types above.
