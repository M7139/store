const origin = (import.meta.env?.VITE_API_ORIGIN || '').replace(/\/$/, '');
let token = null;
let onUnauthorized = () => {};

export function configureAuth(value, callback) {
  token = value;
  onUnauthorized = callback || (() => {});
}

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

export async function api(path, { method = 'GET', body, signal, auth = true } = {}) {
  const headers = { Accept: 'application/json' };
  if (auth && token) headers.Authorization = `Bearer ${token}`;
  const multipart = body instanceof FormData;
  if (body !== undefined && !multipart) headers['Content-Type'] = 'application/json';
  let response;
  try {
    response = await fetch(`${origin}/api${path}`, {
      method, headers, signal, body: body === undefined ? undefined : multipart ? body : JSON.stringify(body),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError('We could not reach the store. Please check your connection and try again.', 0);
  }
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  if (!response.ok) {
    if (response.status === 401 && auth && token) onUnauthorized();
    const message = typeof data === 'object' && data ? data.message : typeof data === 'string' && !data.startsWith('<') ? data : null;
    throw new ApiError(message || (response.status === 403 ? 'You do not have permission to do that.' : 'Something went wrong. Please try again.'), response.status);
  }
  return data;
}

export function imageUrl(path) {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return `${origin}/${path.replace(/^\//, '')}`;
}

// Handles CRLF, multiline data and events split across network chunks.
export function createSseParser(onEvent) {
  let buffer = '';
  return (chunk) => {
    buffer += chunk;
    buffer = buffer.replace(/\r\n/g, '\n');
    let end;
    while ((end = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      let event = 'message';
      const data = [];
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
      }
      if (data.length) onEvent({ event, data: data.join('\n') });
    }
  };
}

export async function streamOrders(authToken, { signal, onEvent, onOpen }) {
  const response = await fetch(`${origin}/api/notifications/orders`, {
    headers: { Accept: 'text/event-stream', Authorization: `Bearer ${authToken}` }, signal,
  });
  if (!response.ok) throw new ApiError('Order notifications are temporarily unavailable.', response.status);
  if (!response.headers.get('content-type')?.includes('text/event-stream') || !response.body) {
    throw new ApiError('The store did not return a notification stream.', 0);
  }
  onOpen?.();
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parse = createSseParser(onEvent);
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      parse(decoder.decode(value, { stream: true }));
    }
  } finally { reader.releaseLock(); }
}
