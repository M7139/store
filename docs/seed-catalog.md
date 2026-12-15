# Sedar Soaps development catalog

The source of truth is [`catalog.json`](../src/main/resources/seed/catalog.json). Edit names, descriptions, BHD prices, stock quantities, and categories there. The catalog contains **13 products**:

| Category | Products |
| --- | --- |
| Bar Soap | Lavender Fields Bar; Rose Petal Bar; Honey & Oat Bar; Cedar & Charcoal Bar |
| Liquid Soap | Aloe Vera Hand Wash; Citrus Grove Hand Wash; Lavender Dusk Hand Wash |
| Gift Sets | Botanical Trio Gift Box; Sink-side Duo; The Sedar Ritual Box |
| Bath Accessories | Bamboo Soap Dish; Cotton Soap Saver; Sage Travel Soap Tin |

Each product has its own bundled PNG in [`seed/images/`](../src/main/resources/seed/images). These are generated demo product photos. Their complete generation prompts are in [`IMAGE-PROMPTS.md`](../src/main/resources/seed/IMAGE-PROMPTS.md).

## Normal startup

`DataSeeder` runs only in the `dev` profile. It installs missing photos under `uploads/products/`, creates missing demo accounts and catalog records, and attaches a primary photo to products that have no images. The ordinary `/uploads/**` handler serves these files; no external image site or image API is contacted at startup.

Repeated startup does not duplicate products, replenish stock, reset passwords, reactivate deactivated products, or overwrite existing product details or administrator-uploaded images. Database writes run in one transaction. Set `APP_SEED_ENABLED=false` to disable development seeding entirely.

The existing verified demo accounts remain `admin@sedar.com` and `customer@sedar.com`; existing account credentials and roles are preserved.

## Explicit one-time replacement of the old catalog

From the project root, with your local PostgreSQL `DB_URL`, `DB_USERNAME`, and `DB_PASSWORD` environment variables configured:

```powershell
node scripts/reset-dev-catalog.mjs --inspect
node scripts/reset-dev-catalog.mjs --apply
```

The reset is separate from startup and never runs automatically. It only accepts a localhost database, and uses the same catalog JSON and bundled photos as the Java seeder. PostgreSQL's `psql` client must be installed or available through `PSQL_PATH`.

The explicit reset removes previous products that have no order or review references, removes old products from shopping bags, and archives referenced products by making them inactive. Past orders, payments, accounts, and reviews remain intact. Archived products remain visible to administrators and can be restored deliberately. Obsolete empty categories are removed; retained historical categories are inactive. Category capitalization is normalized to the new catalog names.

New seed products get the quantities and prices in the JSON. Existing products that already match a new catalog name keep their details, and existing uploaded images are preserved. Repeating the reset does not duplicate the new catalog.

The reset is committed as one database transaction. If an unexpected foreign-key reference or other database error occurs, the database changes roll back. Local image copies are harmless if a transaction fails and can be reused on retry.

## Verification

```powershell
.\mvnw.cmd test
```

Tests cover category size, unique product identifiers, readable bundled photos, repeatable photo installation, and seeder idempotence including stock, price, availability, and uploaded-image preservation.
