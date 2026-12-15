import { test, expect } from '@playwright/test';

const customer = { id: 1, firstName: 'Sara', lastName: 'Ali', email: 'sara@example.com', role: 'CUSTOMER', status: 'ACTIVE', verified: true };
const categories = [{ id: 1, name: 'Bath & body', description: 'Little everyday rituals.', active: true }, { id: 2, name: 'Home essentials', description: 'A thoughtful home.', active: true }];
const products = [
  { id: 1, name: 'Lavender Soap', description: 'A gentle everyday favorite, with a soft lavender scent.', price: 2.5, stockQuantity: 20, active: true, categoryId: 1, categoryName: 'Bath & body' },
  { id: 2, name: 'Everyday Hand Wash', description: 'A simple pleasure for your daily routine.', price: 4.75, stockQuantity: 8, active: true, categoryId: 1, categoryName: 'Bath & body' },
  { id: 3, name: 'Cotton Hand Towel', description: 'Soft, simple and made for everyday.', price: 3.25, stockQuantity: 15, active: true, categoryId: 2, categoryName: 'Home essentials' },
  { id: 4, name: 'Cedar Candle', description: 'Slow down and enjoy a little warmth.', price: 6, stockQuantity: 0, active: true, categoryId: 2, categoryName: 'Home essentials' },
];

async function mockStore(page, { signedIn = false, admin = false, paymentFails = false, sse = false } = {}) {
  const state = { user: { ...customer, role: admin ? 'ADMIN' : 'CUSTOMER' }, products: structuredClone(products), categories: structuredClone(categories), cart: { items: [], total: 0 }, address: null, orders: [], payments: [], reviews: [], images: [], checkoutCount: 0, paymentFails, requests: [], unexpected: [], eventSent: false, stripeEnabled: true, stripePaid: false };
  const total = () => { state.cart.items.forEach(item => { item.subtotal = item.quantity * item.price; }); state.cart.total = state.cart.items.reduce((sum,item) => sum + item.subtotal,0); };
  await page.route('**/api/**', async route => {
    const req = route.request(); const url = new URL(req.url()); const path = url.pathname.replace('/api',''); const method = req.method();
    const body = () => req.postDataJSON();
    state.requests.push({ path, method, headers: req.headers() });
    const ok = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    const fail = (message, status = 409) => ok({ message }, status);
    if (path === '/ai/status') return ok({ enabled: true, connected: !!state.aiConnected, mode: 'chatgpt-plan-local-demo' });
    if (path === '/ai/admin/connection' && method === 'DELETE') { state.aiConnected=false; return ok({ remoteRevocationConfirmed:true }); }
    if (path === '/ai/admin/connection') return ok({ connected:!!state.aiConnected,planEnabled:!!state.aiConnected,email:state.aiConnected?'demo@example.com':null,model:state.aiModel||'demo-model',models:state.aiConnected?[{slug:'demo-model',displayName:'Demo model'},{slug:'second-model',displayName:'Second model'}]:[],registrations:[],issue:null });
    if (path === '/ai/admin/connect') return ok({ authorizationUrl:'https://auth.openai.com/api/accounts/authorize?client_id=dynamic_agent_client' });
    if (path === '/ai/admin/model') { state.aiModel=body().slug; return ok(null); }
    if (path === '/ai/finder') {
      if (state.aiLimited) return fail('ChatGPT plan usage is at its limit. Open Manage usage to review it.',429);
      state.aiFinderInput=body();
      return ok({ summary:'Two floral favorites within your budget.',recommendations:[{product:state.products[0],reason:'Lavender fragrance and a price within your budget.'},{product:state.products[1],reason:'A liquid option for an everyday routine.'}],model:'demo-model' });
    }
    if (path === '/payments/options') return ok({ stripeEnabled: state.stripeEnabled, testMode: true, storeCurrency: 'BHD', stripeCurrency: 'USD', usdPerBhd: 2.65 });
    if (path === '/payments/orders/42/stripe/checkout') {
      if (state.paymentFails) { state.paymentFails = false; return fail('Stripe is temporarily unavailable', 503); }
      if (!state.payments.length) state.payments.push({ id: 1, orderId: 42, amount: state.orders[0].totalAmount, paymentMethod: 'STRIPE', status: 'PENDING', stripeAmount: Number((state.orders[0].totalAmount * 2.65).toFixed(2)), stripeCurrency: 'usd' });
      return ok({ sessionId: 'cs_test_fixture', url: 'https://checkout.stripe.com/c/pay/cs_test_fixture', amount: state.payments[0].stripeAmount, currency: 'usd' });
    }
    if (path === '/payments/orders/42/stripe/refresh') { if (state.stripePaid) state.payments[0].status = 'PAID'; return ok(state.payments[0]); }
    if (path === '/notifications/orders') {
      if (sse) {
        state.eventSent = true;
        return route.fulfill({ contentType: 'text/event-stream', body: 'event: order-status\ndata: Order #42 status changed to SHIPPED\n\n' });
      }
      return route.fulfill({ contentType: 'text/event-stream', body: ': connected\n\n' });
    }
    if (path === '/auth/login') return body().password === 'wrong' ? fail('Invalid email or password',401) : ok({ token: 'mock-token', user: state.user });
    if (path.startsWith('/auth/')) return ok('Please check your email.');
    if (path === '/users/me' && method === 'PUT') { Object.assign(state.user,body()); return ok(state.user); }
    if (path === '/users/me') return ok(state.user);
    if (path === '/users/me/password') return ok('Password changed successfully');
    if (path === '/users/admin') return ok([state.user, { ...customer, id: 2, firstName: 'Omar', email: 'omar@example.com' }]);
    if (/^\/users\/admin\/\d+\/status$/.test(path)) return ok({ ...customer, id: 2, status: body().status });
    if (path === '/categories' && method === 'POST') { const value = { ...body(), id: 3, active: true }; state.categories.push(value); return ok(value); }
    if (path === '/categories') return ok(state.categories);
    if (/^\/categories\/\d+$/.test(path)) { if (method === 'DELETE') { state.categories = state.categories.filter(c => c.id !== Number(path.split('/')[2])); return ok('Deleted'); } return ok(body()); }
    if (path === '/products' && method === 'POST') { const value = { ...body(), id: state.products.length + 1, categoryName: 'Bath & body', active: true }; state.products.push(value); return ok(value); }
    if (path === '/products') {
      let data = state.products.filter(p => p.active);
      if (url.searchParams.get('search')) data = data.filter(p => p.name.toLowerCase().includes(url.searchParams.get('search').toLowerCase()));
      if (url.searchParams.get('categoryId')) data = data.filter(p => String(p.categoryId) === url.searchParams.get('categoryId'));
      return ok({ content: data, page: 0, size: 12, totalElements: data.length, totalPages: 1 });
    }
    if (path === '/products/admin') return ok(state.products);
    if (/^\/products\/\d+\/status$/.test(path)) { const p = state.products.find(p => p.id === Number(path.split('/')[2])); p.active = url.searchParams.get('active') === 'true'; return ok(p); }
    if (/^\/products\/\d+$/.test(path)) {
      const id = Number(path.split('/')[2]); const p = state.products.find(p => p.id === id);
      if (!p) return fail('Product not found',404);
      if (method === 'PUT') Object.assign(p,body());
      if (method === 'DELETE') { state.products = state.products.filter(p => p.id !== id); return ok('Deleted'); }
      return ok(p);
    }
    if (path.includes('/product-images/') && method === 'GET') return ok(state.images);
    if (path === '/product-images/upload') { state.images.push({ id: 1, productId: 1, imageUrl: '/uploads/test.svg', primaryImage: false }); return ok(state.images[0]); }
    if (path === '/product-images/1/primary') { state.images[0].primaryImage = true; return ok(state.images[0]); }
    if (path === '/product-images/1' && method === 'DELETE') { state.images = []; return ok('Deleted'); }
    if (path === '/cart' && method === 'DELETE') { state.cart = { items: [], total: 0 }; return ok('Cleared'); }
    if (path === '/cart') return ok(state.cart);
    if (path === '/cart/items') { const values = body(); const p = state.products.find(p => p.id === values.productId); const item = state.cart.items.find(i => i.productId === p.id); if (item) item.quantity += values.quantity; else state.cart.items.push({ id: p.id, productId: p.id, productName: p.name, price: p.price, quantity: values.quantity }); total(); return ok(state.cart); }
    if (/^\/cart\/items\/\d+$/.test(path)) { const id = Number(path.split('/')[3]); if (method === 'DELETE') state.cart.items = state.cart.items.filter(i => i.id !== id); else state.cart.items.find(i => i.id === id).quantity = body().quantity; total(); return ok(state.cart); }
    if (path === '/addresses/me') {
      if (method === 'DELETE') { state.address = null; return ok('Deleted'); }
      if (method !== 'GET') { state.address = { ...body(), id: 1 }; return ok(state.address); }
      return state.address ? ok(state.address) : fail('Address not found',404);
    }
    if (path === '/orders/checkout') { state.checkoutCount++; const value = { id: 42, status: 'PENDING', totalAmount: state.cart.total, ...state.address, items: structuredClone(state.cart.items), createdAt: '2026-11-17T10:00:00' }; value.id = 42; state.orders.push(value); state.cart = { items: [], total: 0 }; return ok(value); }
    if (path === '/orders/me' || path === '/orders/admin') return ok(state.orders);
    if (path === '/orders/me/42') return ok(state.orders[0]);
    if (path === '/orders/me/42/cancel') { state.orders[0].status = 'CANCELLED'; if (state.payments[0]) state.payments[0].status = state.payments[0].paymentMethod === 'STRIPE' && state.payments[0].status === 'PAID' ? 'REFUNDED' : 'CANCELLED'; return ok(state.orders[0]); }
    if (path === '/orders/admin/42/status') { state.orders[0].status = body().status; return ok(state.orders[0]); }
    if (path === '/payments/orders/42') {
      if (method === 'POST') { if (state.paymentFails) { state.paymentFails = false; return fail('Payment setup is temporarily unavailable',503); } state.payments.push({ id: 1, orderId: 42, amount: state.orders[0].totalAmount, paymentMethod: 'CASH_ON_DELIVERY', status: 'PENDING', createdAt: '2026-11-17T10:00:00' }); return ok(state.payments[0]); }
      return state.payments.length ? ok(state.payments[0]) : fail('Payment not found',404);
    }
    if (path === '/payments/admin' || path === '/payments/me') return ok(state.payments);
    if (path === '/audit-logs') return ok([{ id: 1, userId: 1, action: 'PRODUCT_CREATED', description: 'Created Lavender Soap', createdAt: '2026-11-17T10:00:00' }]);
    if (path === '/reviews/me') return ok(state.reviews);
    if (path === '/reviews/product/1') {
      if (method === 'POST') { state.reviews.push({ ...body(), id: 1, productId: 1, userId: 1, userName: 'Sara Ali', createdAt: '2026-11-17T10:00:00' }); return ok(state.reviews[0]); }
      return ok(state.reviews);
    }
    if (/^\/reviews\/product\//.test(path)) return ok([]);
    if (path === '/reviews/1') { if (method === 'DELETE') { state.reviews = []; return ok('Deleted'); } Object.assign(state.reviews[0],body()); return ok(state.reviews[0]); }
    state.unexpected.push(`${method} ${path}`);
    return fail(`Unexpected mock request: ${method} ${path}`,500);
  });
  await page.route('**/uploads/test.svg', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#dce4d1"/></svg>' }));
  if (signedIn) await page.addInitScript(session => sessionStorage.setItem('sedar-soaps-session', JSON.stringify(session)), { token: 'mock-token', user: state.user });
  return state;
}

async function addProduct(page) {
  await page.goto('/products/1');
  await page.getByRole('button', { name: 'Add to bag', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Added to your bag.' })).toBeVisible();
}
async function fillAddress(page) {
  await page.getByLabel('House / building').fill('12');
  await page.getByLabel('Road', { exact: true }).fill('34');
  await page.getByLabel('Block', { exact: true }).fill('567');
  await page.getByLabel('Area (optional)').fill('Manama');
  await page.getByLabel('Phone number').fill('39123456');
  await page.getByRole('button', { name: 'Save delivery address' }).click();
  await expect(page.getByRole('button', { name: 'Place your order' })).toBeEnabled();
}

test('responsive catalog, category filtering, search and empty state', async ({ page }) => {
  const state = await mockStore(page);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Good things. Simple pleasures.' })).toBeVisible();
  await expect(page.locator('.product-card')).toHaveCount(4);
  await page.screenshot({ path: 'test-results/store-desktop.png', fullPage: true });
  await page.getByRole('button', { name: 'Home essentials', exact: true }).click();
  await expect(page.locator('.product-card')).toHaveCount(2);
  await page.getByRole('button', { name: 'All favorites' }).click();
  await page.getByRole('textbox', { name: 'Search products' }).fill('Lavender');
  await page.getByRole('button', { name: 'Submit search' }).click();
  await expect(page.locator('.product-card')).toHaveCount(1);
  await page.getByRole('textbox', { name: 'Search products' }).fill('Nothing matches');
  await page.getByRole('button', { name: 'Submit search' }).click();
  await expect(page.getByRole('heading', { name: 'No matches just yet.' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.product-card')).toHaveCount(4);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/store-mobile.png', fullPage: true });
  await page.getByRole('button', { name: 'Toggle navigation' }).click();
  await expect(page.getByRole('navigation', { name: 'Mobile navigation' })).toBeVisible();
  expect(errors).toEqual([]); expect(state.unexpected).toEqual([]);
});

test('sign in, bag quantities, saved address, checkout, payment and cancellation', async ({ page }) => {
  const state = await mockStore(page);
  await page.goto('/cart');
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Email address').fill(customer.email);
  await page.getByLabel('Password', { exact: true }).fill('password123');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/cart$/);
  await addProduct(page);
  await page.getByRole('link', { name: /Shopping bag/ }).click();
  await page.getByRole('button', { name: 'Increase Lavender Soap quantity' }).click();
  await expect(page.getByText('2 items in your bag')).toBeVisible();
  await page.getByRole('link', { name: 'Continue to checkout' }).click();
  await fillAddress(page);
  await page.getByRole('button', { name: 'Place your order' }).click();
  await expect(page).toHaveURL(/\/orders\/42(?:\?payment=cash)?$/);
  await expect(page.getByRole('heading', { name: 'Order #42', exact: true })).toBeVisible();
  await expect(page.locator('main').getByText('Cash on delivery', { exact: true })).toBeVisible();
  expect(state.checkoutCount).toBe(1); expect(state.payments).toHaveLength(1);
  await page.getByRole('button', { name: 'Cancel order', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel order', exact: true }).click();
  await expect(page.getByText('This order was cancelled.')).toBeVisible();
  expect(state.unexpected).toEqual([]);
});

test('payment recovery never creates a duplicate checkout', async ({ page }) => {
  const state = await mockStore(page, { signedIn: true, paymentFails: true });
  await addProduct(page);
  await page.goto('/checkout');
  await fillAddress(page);
  await page.getByRole('button', { name: 'Place your order' }).click();
  await expect(page).toHaveURL(/\/orders\/42(?:\?payment=cash)?$/);
  await page.getByRole('button', { name: 'Set up cash on delivery' }).click();
  await expect(page.locator('main').getByText('Cash on delivery', { exact: true })).toBeVisible();
  expect(state.checkoutCount).toBe(1); expect(state.payments).toHaveLength(1); expect(state.unexpected).toEqual([]);
});

test('profile changes, review lifecycle and password change sign out', async ({ page }) => {
  const state = await mockStore(page, { signedIn: true });
  await page.goto('/account');
  await page.getByLabel('First name').fill('Sarah');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: 'Hello, Sarah.' })).toBeVisible();
  await page.goto('/products/1');
  await page.getByLabel('Your thoughts').fill('A lovely everyday favorite.');
  await page.getByRole('button', { name: 'Post review' }).click();
  await expect(page.locator('.review').getByText('A lovely everyday favorite.')).toBeVisible();
  await page.goto('/account/reviews');
  await page.getByRole('button', { name: 'Edit review' }).click();
  await page.getByRole('dialog').getByLabel('Your thoughts').fill('Updated thoughts.');
  await page.getByRole('button', { name: 'Save review' }).click();
  await expect(page.locator('.review').getByText('Updated thoughts.')).toBeVisible();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Delete review', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your story is still being written.' })).toBeVisible();
  await page.goto('/account/password');
  await page.getByLabel('Current password', { exact: true }).fill('password123');
  await page.getByLabel('New password', { exact: true }).fill('newpassword123');
  await page.getByLabel('Confirm new password').fill('newpassword123');
  await page.getByRole('button', { name: 'Change password', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate(() => sessionStorage.getItem('sedar-soaps-session'))).toBeNull();
  expect(state.unexpected).toEqual([]);
});

test('admin category and product management, image upload and availability', async ({ page }) => {
  const state = await mockStore(page, { signedIn: true, admin: true });
  await page.goto('/admin/categories');
  await page.getByRole('button', { name: 'Add category' }).click();
  await page.getByLabel('Category name').fill('Gifts');
  await page.getByLabel('Description').fill('A little joy for someone special.');
  await page.getByRole('button', { name: 'Save category' }).click();
  await expect(page.getByRole('heading', { name: 'Gifts', exact: true })).toBeVisible();
  await page.goto('/admin/products');
  await page.getByRole('button', { name: 'Add product' }).click();
  await page.getByLabel('Product name').fill('Garden Soap');
  await page.getByLabel('Description').fill('Freshly picked joy.');
  await page.getByLabel('Price', { exact: true }).fill('3.5');
  await page.getByLabel('Stock quantity').fill('25');
  await page.getByLabel('Category', { exact: true }).selectOption('1');
  await page.getByRole('button', { name: 'Save product' }).click();
  await expect(page.getByRole('cell', { name: 'Garden Soap', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit Garden Soap', exact: true }).click();
  await page.getByLabel('Price', { exact: true }).fill('4');
  await page.getByRole('button', { name: 'Save product' }).click();
  await page.getByRole('button', { name: 'Deactivate Garden Soap', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Activate Garden Soap', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Manage images for Lavender Soap' }).click();
  await page.getByLabel('Upload an image').setInputFiles({ name: 'soap.png', mimeType: 'image/png', buffer: Buffer.from('test-image') });
  await page.getByRole('button', { name: 'Upload image', exact: true }).click();
  await page.getByRole('button', { name: 'Make primary' }).click();
  await expect(page.getByRole('button', { name: '✓ Primary image' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete image', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm delete' }).click();
  await expect(page.getByText('No images yet. Add the first one above.')).toBeVisible();
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('button', { name: 'Delete Garden Soap', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete product', exact: true }).click();
  await expect(page.getByRole('cell', { name: 'Garden Soap', exact: true })).toHaveCount(0);
  expect(state.unexpected).toEqual([]);
});

test('admin order workflow, users, payment ledger and audit activity', async ({ page }) => {
  const state = await mockStore(page, { signedIn: true, admin: true });
  state.orders.push({ id: 42, status: 'PENDING', totalAmount: 5, house: '12', road: '34', block: '567', phoneNumber: '39123456', items: [{ id: 1, productId: 1, productName: 'Lavender Soap', quantity: 2, price: 2.5, subtotal: 5 }], createdAt: '2026-11-17T10:00:00' });
  state.payments.push({ id: 1, orderId: 42, amount: 5, status: 'PENDING', createdAt: '2026-11-17T10:00:00' });
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Recent orders' })).toBeVisible();
  await page.goto('/admin/orders');
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await expect(page.getByLabel('Move order to').locator('option')).toHaveCount(3);
  await page.getByLabel('Move order to').selectOption('CONFIRMED');
  await page.getByRole('button', { name: 'Update status', exact: true }).click();
  await expect(page.getByRole('dialog').locator('.status')).toHaveText('Confirmed');
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.goto('/admin/users');
  await page.getByRole('row').filter({ hasText: 'omar@example.com' }).getByRole('button', { name: 'Deactivate' }).click();
  await page.getByRole('button', { name: 'Confirm change' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goto('/admin/payments');
  await expect(page.getByRole('cell', { name: '#42' })).toBeVisible();
  await page.goto('/admin/activity');
  await expect(page.getByRole('cell', { name: 'Created Lavender Soap' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(state.unexpected).toEqual([]);
});

test('notification event uses bearer headers and appears in the notification tray', async ({ page }) => {
  const state = await mockStore(page, { signedIn: true, sse: true });
  await page.goto('/');
  await expect(page.getByRole('status').filter({ hasText: 'Order #42 status changed to SHIPPED' })).toBeVisible();
  await page.getByRole('button', { name: 'Order notifications' }).click();
  await expect(page.locator('.notification-item')).toContainText('Order #42 status changed to SHIPPED');
  const req = state.requests.find(req => req.path === '/notifications/orders');
  expect(req.headers.authorization).toBe('Bearer mock-token');
  await page.getByRole('button', { name: 'Clear updates' }).click();
  await expect(page.locator('.notification-item')).toHaveCount(0);
});

test('failed login is actionable, reset token route works, customers cannot enter admin', async ({ page }) => {
  await mockStore(page);
  await page.goto('/login');
  await page.getByLabel('Email address').fill(customer.email);
  await page.getByLabel('Password', { exact: true }).fill('wrong');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Invalid email or password');
  await page.goto('/reset-password?token=reset-test');
  await expect(page.getByLabel('Reset token from your email')).toHaveValue('reset-test');
  await page.getByLabel('New password', { exact: true }).fill('newpassword123');
  await page.getByLabel('Confirm password').fill('newpassword123');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(page.getByRole('heading', { name: 'You’re all set.' })).toBeVisible();
  await page.goto('/login');
  await page.getByLabel('Email address').fill(customer.email);
  await page.getByLabel('Password', { exact: true }).fill('password123');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'This area is for store administrators.' })).toBeVisible();
});

test('catalog API failure has a working retry', async ({ page }) => {
  await mockStore(page);
  let fail = true;
  await page.route('**/api/products?**', async route => {
    if (fail) return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'The store is temporarily unavailable.' }) });
    await route.fallback();
  });
  await page.goto('/shop');
  await expect(page.getByRole('alert')).toContainText('The store is temporarily unavailable.');
  fail = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.product-card')).toHaveCount(4);
});

test('Stripe test checkout shows USD quote, redirects and verifies payment on return', async ({ page }) => {
  const state = await mockStore(page, { signedIn: true });
  await page.route('https://checkout.stripe.com/**', route => route.fulfill({ contentType: 'text/html', body: '<h1>Stripe test checkout</h1>' }));
  await addProduct(page);
  await page.goto('/checkout');
  await fillAddress(page);
  await page.getByRole('radio', { name: /Card.*Stripe test/ }).check();
  await expect(page.locator('.order-summary .test-payment-note')).toContainText('$6.63 USD');
  await page.getByRole('button', { name: 'Continue to Stripe test' }).click();
  await expect(page).toHaveURL('https://checkout.stripe.com/c/pay/cs_test_fixture');
  expect(state.checkoutCount).toBe(1);
  expect(state.payments[0].paymentMethod).toBe('STRIPE');
  state.stripePaid = true;
  await page.goto('/orders/42?stripe=success');
  await expect(page.locator('.order-detail-layout aside .status')).toHaveText('Paid');
  await expect(page.getByText('Stripe has verified this test payment.', { exact: false })).toBeVisible();
  expect(state.requests.some(r => r.path === '/payments/orders/42/stripe/refresh' && r.method === 'POST')).toBe(true);
  await page.getByRole('button', { name: 'Cancel order', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel order', exact: true }).click();
  await expect(page.locator('.order-detail-layout aside .status')).toHaveText('Refunded');
  expect(state.unexpected).toEqual([]);
});

test('an unverified success URL stays unpaid and a closed checkout can resume the saved order', async ({ page }) => {
  const state = await mockStore(page, { signedIn: true });
  state.orders.push({ id: 42, status: 'PENDING', totalAmount: 2.5, items: [], house: '12', road: '34', block: '567', phoneNumber: '39123456', createdAt: '2026-11-17T10:00:00' });
  state.payments.push({ id: 1, orderId: 42, amount: 2.5, paymentMethod: 'STRIPE', status: 'PENDING', stripeAmount: 6.63, stripeCurrency: 'usd' });
  await page.goto('/orders/42?stripe=success');
  await expect(page.locator('.order-detail-layout aside .status')).toHaveText('Pending');
  await expect(page.getByText('Payment is awaiting confirmation from Stripe.')).toBeVisible();
  await page.goto('/orders/42?stripe=cancelled');
  await expect(page.getByText('Checkout was closed.', { exact: false })).toBeVisible();
  await page.route('https://checkout.stripe.com/**', route => route.fulfill({ contentType: 'text/html', body: '<h1>Stripe test checkout</h1>' }));
  await page.getByRole('button', { name: 'Resume Stripe test checkout' }).click();
  await expect(page).toHaveURL('https://checkout.stripe.com/c/pay/cs_test_fixture');
  expect(state.checkoutCount).toBe(0);
  expect(state.unexpected).toEqual([]);
});

test('unconfigured Stripe stays unavailable and cash checkout remains enabled', async ({ page }) => {
  const state = await mockStore(page, { signedIn: true });
  state.stripeEnabled = false;
  await addProduct(page);
  await page.goto('/checkout');
  await fillAddress(page);
  await expect(page.getByRole('radio', { name: /Card.*Stripe test/ })).toBeDisabled();
  await expect(page.getByRole('radio', { name: /Cash on delivery/ })).toBeChecked();
  await expect(page.getByRole('button', { name: 'Place your order' })).toBeEnabled();
});

test('failed Stripe setup recovers from the saved order without a duplicate checkout', async ({ page }) => {
  const state = await mockStore(page, { signedIn: true, paymentFails: true });
  await addProduct(page);
  await page.goto('/checkout');
  await fillAddress(page);
  await page.getByRole('radio', { name: /Card.*Stripe test/ }).check();
  await page.getByRole('button', { name: 'Continue to Stripe test' }).click();
  await expect(page).toHaveURL(/\/orders\/42\?payment=stripe$/);
  await page.route('https://checkout.stripe.com/**', route => route.fulfill({ contentType: 'text/html', body: '<h1>Stripe test checkout</h1>' }));
  await page.getByRole('button', { name: 'Pay by card', exact: false }).click();
  await expect(page).toHaveURL('https://checkout.stripe.com/c/pay/cs_test_fixture');
  expect(state.checkoutCount).toBe(1);
  expect(state.unexpected).toEqual([]);
});

test('Soap Finder shows connection state, recommends real products and adds to bag', async ({ page }) => {
  const state=await mockStore(page,{signedIn:true});
  await page.goto('/soap-finder');
  await expect(page.getByRole('button',{name:'Find my soaps'})).toBeDisabled();
  await expect(page.getByText('The demo’s ChatGPT connection is not ready yet.')).toBeVisible();
  state.aiConnected=true;
  await page.reload();
  await page.getByRole('button',{name:'A floral gift under 10 BHD',exact:true}).click();
  await page.getByLabel('Maximum price per product (BHD)').fill('5');
  await page.getByRole('button',{name:'Find my soaps'}).click();
  await expect(page.locator('.finder-pick')).toHaveCount(2);
  expect(state.aiFinderInput.maximumBudget).toBe(5);
  await page.locator('.finder-pick').filter({hasText:'Lavender Soap'}).getByRole('button',{name:'Add to bag'}).click();
  await expect(page.getByRole('link',{name:'Shopping bag, 1 items'})).toBeVisible();
  await page.screenshot({path:'test-results/soap-finder-desktop.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:'test-results/soap-finder-mobile.png',fullPage:true});
  expect(state.unexpected).toEqual([]);
});

test('admin product editor stays manual without AI generation', async ({ page }) => {
  const state=await mockStore(page,{signedIn:true,admin:true}); state.aiConnected=true;
  await page.goto('/admin/products');
  await page.getByRole('button',{name:'Add product',exact:true}).click();
  await expect(page.getByText('Draft this listing with AI',{exact:false})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Generate draft',exact:true})).toHaveCount(0);
  await page.getByLabel('Product name',{exact:true}).fill('Evening Lavender Bar');
  await page.getByLabel('Price',{exact:true}).fill('2.75');
  await page.getByLabel('Stock quantity').fill('18');
  await page.getByLabel('Category',{exact:true}).selectOption('1');
  await page.getByRole('button',{name:'Save product',exact:true}).click();
  await expect(page.getByRole('cell',{name:'Evening Lavender Bar',exact:true})).toBeVisible();
  expect(state.requests.filter(r=>r.path.startsWith('/ai/'))).toHaveLength(0);
  expect(state.unexpected).toEqual([]);
});

test('AI studio controls eligible models and disconnects the local demo connection', async ({ page }) => {
  const state=await mockStore(page,{signedIn:true,admin:true}); state.aiConnected=true;
  await page.goto('/admin/ai');
  await expect(page.getByText('demo@example.com',{exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'Manage usage',exact:true})).toHaveAttribute('href','https://chatgpt.com/settings/usage');
  await page.getByLabel('AI model',{exact:true}).selectOption('second-model');
  await expect.poll(()=>state.aiModel).toBe('second-model');
  await page.getByRole('button',{name:'Disconnect ChatGPT',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Disconnect ChatGPT',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Bring your ChatGPT plan.'})).toBeVisible();
  await page.route('https://auth.openai.com/**',route=>route.fulfill({contentType:'text/html',body:'<h1>ChatGPT sign-in</h1>'}));
  await page.getByRole('button',{name:'Continue with ChatGPT'}).click();
  await expect(page).toHaveURL(/https:\/\/auth.openai.com\/api\/accounts\/authorize/);
  expect(state.unexpected).toEqual([]);
});

test('Soap Finder usage limit shows a customer message without admin controls', async ({ page }) => {
  const state=await mockStore(page,{signedIn:true}); state.aiConnected=true; state.aiLimited=true;
  await page.goto('/soap-finder');
  await page.getByLabel('What are you looking for?').fill('Lavender bar soap under 5 BHD');
  await page.getByRole('button',{name:'Find my soaps'}).click();
  await expect(page.getByRole('alert')).toContainText('Soap Finder is temporarily unavailable.');
  await expect(page.getByRole('link',{name:'Manage usage'})).toHaveCount(0);
  await expect(page.locator('.finder-pick')).toHaveCount(0);
});
