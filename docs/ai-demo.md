# Sedar Soaps: local ChatGPT demo

The customer AI feature is:

- **Soap Finder** at `/soap-finder`: customers describe scent, gifting, and shopping preferences, optionally filter by BHD price or category, and receive up to three current in-stock products with explanations and View product / Add to bag actions.

## Connect your ChatGPT plan

1. Run Spring Boot using the existing development configuration on `127.0.0.1:9091`.
2. Run `npm.cmd run dev` in `frontend/` and open **http://127.0.0.1:5173**.
3. Sign in to the store as your administrator and open **Manage store → AI studio**, or visit **http://127.0.0.1:5173/admin/ai**.
4. Click **Continue with ChatGPT**. Sign in personally, select the appropriate ChatGPT account/workspace, and authorize this demo to use your ChatGPT plan. The application returns to AI studio when the connection is complete.
5. Dismiss the first-connection plan notice and choose a model from the account-specific list if desired. Models are discovered from the connected account rather than hard-coded.
6. Open Soap Finder in a customer tab to demonstrate recommendations. Product creation and editing remain manual.

Use `127.0.0.1` consistently, including `APP_FRONTEND_BASE_URL`. The OAuth callback is **http://127.0.0.1:9091/auth/callback**; the backend must be running before sign-in starts. Preview on port `4173` is supported when `APP_FRONTEND_BASE_URL=http://127.0.0.1:4173`.

You do **not** enter an OpenAI API key for this flow. Your account must grant `chatgpt.tokens.use.direct`; identity-only consent does not enable inference. Access remains subject to your account's eligibility, model availability, and usage allowance. A **Manage usage** link opens ChatGPT's usage settings. Requests never silently fall back to separately billed API usage.

The demo operator's connected ChatGPT account powers customer recommendations on this computer. AI studio remains available to administrators solely to manage that connection, not to generate product listings. Do not expose this server or connection publicly.

## Storage and controls

ChatGPT sign-in is separate from store authentication. Existing customer/admin store sessions continue to use the current JWT flow.

The host identifier and each issued account registration are retained in **`.local/ai/chatgpt.json`**, which is ignored by Git and protected with owner-only filesystem permissions. OpenAI access, refresh, and ID tokens stay in this local backend storage. They are never returned to customer/admin APIs, put in browser storage, or added to product data. The saved registration is reused when reconnecting to that account; another account can be registered separately.

AI studio can disconnect the active account. The backend attempts to revoke its renewable session, then clears its credentials locally while retaining the account/client registration. If remote revocation cannot be confirmed, the UI reports that and links to ChatGPT settings. Changing a store tab or signing out of a store account does not disconnect the operator's demo AI connection; use AI studio to do that.

The feature is enabled only in the `dev` profile, with **`app.ai.enabled=true`** by default there. Set **`AI_DEMO_ENABLED=false`** to disable it. The development server binds to loopback, and an additional filter rejects nonlocal AI requests and unapproved browser origins. Production profiles do not create these AI controllers or the credential store.

## Data and behavior

The assistant receives the entered shopping request or administrator facts, plus only the relevant product/category catalog data. It does not receive addresses, passwords, payment information, or order histories.

Recommendations are checked against eligible catalog IDs, BHD budget, selected category, and stock. Availability is checked again after generation. Invented product IDs and duplicate picks are rejected. If no products meet the filters, the app returns a clear empty result without making an inference request.

Product creation and editing are manual. The optional image alt text field remains available for administrators and is used by storefront images.

Inference uses the documented subscription route: `POST https://api.openai.com/v1/responses` with the authorized OAuth bearer token, account-discovered model, `store:false`, `stream:true`, and an input array. The backend requires a completed event before accepting the text; interrupted or failed streams do not produce usable recommendations. Usage-limit errors are shown without changing billing paths. The demo limits each store account to 12 AI requests per five minutes, with at most two requests running together.

The development Hibernate schema update adds nullable **`products.image_alt_text varchar(180)`** on restart. For a separately migrated database, add that column before using this version.

## Checks

```powershell
.\mvnw.cmd test
cd frontend
npm.cmd test
npm.cmd run test:e2e
npm.cmd run build
```

Tests cover OAuth state, browser binding, PKCE, account identity checks, granted scopes, rotating refresh tokens, model selection, completed-stream handling, local-origin restrictions, admin permissions, catalog/budget checks, manual product editing without AI, and customer usage-limit UI. Automated provider calls are mocked. Completing the personal ChatGPT authorization and generating a real recommendation remain the final account-specific checks.

## Official references

- [Local apps and ChatGPT plan usage](https://developers.openai.com/siwc/token-sharing-open-source)
- [Registration and sign-in](https://developers.openai.com/siwc/token-sharing-open-source/sign-in)
- [Models and inference](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference)
- [Preview limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)
- [Accounts and sessions](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions)
