import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { api, ApiError, configureAuth, createSseParser, streamOrders } from '../src/api.js';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; configureAuth(null); });

test('JSON requests include the bearer token and preserve the DTO shape', async () => {
  configureAuth('customer-token');
  globalThis.fetch = async (url, init) => {
    assert.equal(url, '/api/cart/items');
    assert.equal(init.headers.Authorization, 'Bearer customer-token');
    assert.equal(init.headers['Content-Type'], 'application/json');
    assert.deepEqual(JSON.parse(init.body), { productId: 7, quantity: 2 });
    return Response.json({ items: [{ id: 1, quantity: 2 }], total: 5 });
  };
  assert.equal((await api('/cart/items', { method: 'POST', body: { productId: 7, quantity: 2 } })).total, 5);
});

test('auth requests never send a previous account token', async () => {
  configureAuth('old-token');
  globalThis.fetch = async (url, init) => {
    assert.equal(init.headers.Authorization, undefined);
    return Response.json({ token: 'new-token' });
  };
  await api('/auth/login', { method: 'POST', auth: false, body: { email: 'a@b.com', password: 'password' } });
});

test('multipart uploads let the browser supply its boundary', async () => {
  globalThis.fetch = async (url, init) => {
    assert.equal(init.headers['Content-Type'], undefined);
    assert.ok(init.body instanceof FormData);
    assert.equal(init.body.get('productId'), '3');
    return Response.json({ id: 1 });
  };
  const body = new FormData(); body.set('productId', '3');
  await api('/product-images/upload', { method: 'POST', body });
});

test('backend validation messages and status are retained', async () => {
  globalThis.fetch = async () => Response.json({ message: 'Not enough stock for Lavender Soap' }, { status: 409 });
  await assert.rejects(api('/orders/checkout', { method: 'POST' }), error => error instanceof ApiError && error.status === 409 && error.message === 'Not enough stock for Lavender Soap');
});

test('401 expires an authenticated session without expiring a failed login', async () => {
  let expired = 0;
  configureAuth('expired', () => expired++);
  globalThis.fetch = async () => new Response('', { status: 401 });
  await assert.rejects(api('/users/me'));
  assert.equal(expired, 1);
  await assert.rejects(api('/auth/login', { method: 'POST', auth: false }));
  assert.equal(expired, 1);
});

test('network errors provide a readable failure and preserve aborts', async () => {
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(api('/products'), error => error.status === 0 && /reach the store/.test(error.message));
  globalThis.fetch = async () => { throw new DOMException('Aborted', 'AbortError'); };
  await assert.rejects(api('/products'), { name: 'AbortError' });
});

test('SSE parser handles split delimiters, CRLF, comments and multiline events', () => {
  const events = [];
  const parse = createSseParser(event => events.push(event));
  parse(': heartbeat\r');
  parse('\n\r\nevent: order-sta');
  parse('tus\r\ndata: Order #1\r\ndata: Confirmed\r\n\r');
  assert.deepEqual(events, []);
  parse('\nevent: order-status\ndata: Second event\n\n');
  assert.deepEqual(events, [
    { event: 'order-status', data: 'Order #1\nConfirmed' },
    { event: 'order-status', data: 'Second event' },
  ]);
});

test('authenticated notification streams use headers and decode chunked events', async () => {
  const encoder = new TextEncoder();
  globalThis.fetch = async (url, init) => {
    assert.equal(url, '/api/notifications/orders');
    assert.equal(init.headers.Authorization, 'Bearer notification-token');
    return new Response(new ReadableStream({ start(controller) {
      controller.enqueue(encoder.encode('event: order-status\ndata: Order #4 status '));
      controller.enqueue(encoder.encode('changed to SHIPPED\n\n')); controller.close();
    } }), { headers: { 'Content-Type': 'text/event-stream' } });
  };
  let opened = false; const events = [];
  await streamOrders('notification-token', { onOpen: () => { opened = true; }, onEvent: event => events.push(event), signal: new AbortController().signal });
  assert.equal(opened, true);
  assert.deepEqual(events, [{ event: 'order-status', data: 'Order #4 status changed to SHIPPED' }]);
});
