// Explicit, local-only catalog replacement. Ordinary application startup never runs this script.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const inspect = process.argv.includes('--inspect');
if (!inspect && !process.argv.includes('--apply')) {
  console.error('Usage: node scripts/reset-dev-catalog.mjs --inspect | --apply');
  process.exit(1);
}
let environment = process.env;
if (process.argv.includes('--stdin-config')) {
  if (process.stdin.isTTY) process.stdin.setRawMode(true);
  const input = createInterface({ input: process.stdin });
  environment = await new Promise(resolve => input.once('line', line => { input.close(); resolve(JSON.parse(line)); }));
}
if (!environment.DB_URL || !environment.DB_USERNAME || !environment.DB_PASSWORD) {
  throw new Error('Set DB_URL, DB_USERNAME, and DB_PASSWORD for your local development database.');
}
const database = new URL(environment.DB_URL.replace(/^jdbc:/, ''));
if (!['localhost', '127.0.0.1', '[::1]'].includes(database.hostname)) {
  throw new Error('This reset script only operates on a local development database.');
}
const candidates = [environment.PSQL_PATH, 'C:/Program Files/PostgreSQL/17/bin/psql.exe', 'C:/Program Files/PostgreSQL/16/bin/psql.exe'];
const executable = candidates.find(candidate => candidate && fs.existsSync(candidate)) || 'psql';
let sql;
if (inspect) {
  sql = `SELECT current_database();
    SELECT c.name AS category, p.name AS product, p.active,
      (SELECT count(*) FROM order_items oi WHERE oi.product_id=p.id) AS order_references
    FROM products p JOIN categories c ON c.id=p.category_id ORDER BY c.name,p.name;
    SELECT conrelid::regclass AS referencing_table, pg_get_constraintdef(oid) AS definition
    FROM pg_constraint WHERE confrelid='public.products'::regclass AND contype='f';`;
} else {
  const raw = fs.readFileSync(path.join(root, 'src/main/resources/seed/catalog.json'), 'utf8');
  const catalog = JSON.parse(raw);
  const names = new Set();
  const slugs = new Set();
  for (const category of catalog.categories) {
    if (category.products.length < 3 || category.products.length > 5) throw new Error('Expected 3 to 5 products per category');
    for (const product of category.products) {
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(product.slug) || slugs.has(product.slug) || names.has(product.name.toLowerCase())) throw new Error('Invalid or duplicate product');
      slugs.add(product.slug); names.add(product.name.toLowerCase());
      const filename = `sedar-${product.slug}.png`;
      const source = path.join(root, 'src/main/resources/seed/images', filename);
      if (!fs.existsSync(source)) throw new Error(`Missing bundled photo: ${filename}`);
    }
  }
  const destination = path.join(root,'uploads/products');
  fs.mkdirSync(destination,{ recursive:true });
  for (const slug of slugs) {
    const filename = `sedar-${slug}.png`;
    const target = path.join(destination,filename);
    if (!fs.existsSync(target)) fs.copyFileSync(path.join(root,'src/main/resources/seed/images',filename),target);
  }
  if (raw.includes('$sedarCatalog$')) throw new Error('Invalid catalog delimiter');
  sql = `BEGIN;
    LOCK TABLE public.products IN SHARE ROW EXCLUSIVE MODE;
    CREATE TEMP TABLE desired_catalog ON COMMIT DROP AS
    SELECT cat->>'name' AS category_name, cat->>'description' AS category_description,
           item->>'name' AS name, item->>'description' AS description,
           (item->>'price')::numeric AS price, (item->>'stockQuantity')::integer AS stock_quantity,
           '/uploads/products/sedar-' || (item->>'slug') || '.png' AS image_url
    FROM jsonb_array_elements(($sedarCatalog$${raw}$sedarCatalog$::jsonb)->'categories') cat
    CROSS JOIN LATERAL jsonb_array_elements(cat->'products') item;
    CREATE TEMP TABLE replaced_products ON COMMIT DROP AS
      SELECT id FROM products WHERE lower(name) NOT IN (SELECT lower(name) FROM desired_catalog);
    DELETE FROM cart_items WHERE product_id IN (SELECT id FROM replaced_products);
    UPDATE products SET active=false, updated_at=localtimestamp, version=version+1 WHERE id IN (SELECT id FROM replaced_products);
    CREATE TEMP TABLE removable_products ON COMMIT DROP AS
      SELECT p.id FROM products p JOIN replaced_products r ON r.id=p.id
      WHERE NOT EXISTS (SELECT 1 FROM order_items oi WHERE oi.product_id=p.id)
        AND NOT EXISTS (SELECT 1 FROM product_reviews pr WHERE pr.product_id=p.id);
    DELETE FROM product_images WHERE product_id IN (SELECT id FROM removable_products);
    DELETE FROM products WHERE id IN (SELECT id FROM removable_products);
    DELETE FROM categories WHERE NOT EXISTS (SELECT 1 FROM products WHERE category_id=categories.id)
      AND lower(name) NOT IN (SELECT lower(category_name) FROM desired_catalog);
    UPDATE categories SET active=false, updated_at=localtimestamp;
    UPDATE categories c SET name=d.category_name,description=d.category_description,active=true,updated_at=localtimestamp
      FROM (SELECT DISTINCT category_name,category_description FROM desired_catalog) d
      WHERE c.id=(SELECT candidate.id FROM categories candidate
        WHERE lower(candidate.name)=lower(d.category_name)
        ORDER BY (candidate.name=d.category_name) DESC,candidate.id LIMIT 1);
    INSERT INTO categories(name,description,active,created_at,updated_at)
      SELECT DISTINCT category_name,category_description,true,localtimestamp,localtimestamp FROM desired_catalog
      ON CONFLICT (name) DO UPDATE SET description=excluded.description,active=true,updated_at=localtimestamp;
    INSERT INTO products(name,description,price,stock_quantity,active,category_id,created_at,updated_at,version)
      SELECT d.name,d.description,d.price,d.stock_quantity,true,c.id,localtimestamp,localtimestamp,0
      FROM desired_catalog d JOIN categories c ON c.name=d.category_name
      WHERE NOT EXISTS (SELECT 1 FROM products p WHERE lower(p.name)=lower(d.name));
    INSERT INTO product_images(image_url,primary_image,product_id,created_at)
      SELECT d.image_url,true,p.id,localtimestamp FROM desired_catalog d
      JOIN products p ON lower(p.name)=lower(d.name)
      WHERE NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.product_id=p.id);
    SELECT c.name AS category,count(*) AS active_products,
      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM product_images pi WHERE pi.product_id=p.id AND pi.primary_image)) AS with_primary_photo
      FROM products p JOIN categories c ON c.id=p.category_id WHERE p.active GROUP BY c.name ORDER BY c.name;
    SELECT count(*) AS archived_products_preserving_history FROM products WHERE NOT active;
    COMMIT;`;
}
const result = spawnSync(executable, ['-X','-w','-v','ON_ERROR_STOP=1','-h',database.hostname,'-p',database.port || '5432','-U',environment.DB_USERNAME,'-d',database.pathname.slice(1)], {
  input:sql, env:{ ...process.env, PGPASSWORD:environment.DB_PASSWORD }, encoding:'utf8', maxBuffer:4*1024*1024,
});
process.stdout.write(result.stdout || '');
process.stderr.write(result.stderr || '');
if (result.error) console.error('Could not start psql. Install PostgreSQL client tools or set PSQL_PATH.');
process.exit(result.status ?? 1);
