import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, configureAuth, streamOrders } from './api';

const Store = createContext(null);
const SESSION_KEY = 'sedar-soaps-session';
function readSession() {
  try { return JSON.parse(sessionStorage.getItem(SESSION_KEY)) || null; } catch { return null; }
}

export function StoreProvider({ children }) {
  const [session, setSession] = useState(readSession);
  const [cart, setCart] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [streamState, setStreamState] = useState('offline');
  const [orderVersion, setOrderVersion] = useState(0);
  const toastTimers = useRef(new Set());
  const toast = useCallback((message, type = 'success') => {
    const id = crypto.randomUUID();
    setToasts(current => [...current.slice(-3), { id, message, type }]);
    const timer = setTimeout(() => {
      setToasts(current => current.filter(item => item.id !== id));
      toastTimers.current.delete(timer);
    }, 6500);
    toastTimers.current.add(timer);
  }, []);
  useEffect(() => () => toastTimers.current.forEach(clearTimeout), []);

  const logout = useCallback(() => {
    sessionStorage.removeItem(SESSION_KEY);
    configureAuth(null);
    setSession(null); setCart(null); setNotifications([]);
  }, []);
  const expire = useCallback(() => { logout(); toast('Your session expired. Please sign in again.', 'error'); }, [logout, toast]);
  // Configure before descendants issue their initial requests.
  configureAuth(session?.token, expire);
  const login = (data) => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(data));
    configureAuth(data.token, expire); setSession(data);
  };
  const updateUser = (user) => setSession(current => {
    if (!current) return current;
    const next = { ...current, user };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
    return next;
  });
  const refreshCart = useCallback(async () => {
    if (!session?.token) return null;
    const result = await api('/cart'); setCart(result); return result;
  }, [session?.token]);

  useEffect(() => {
    if (!session?.token) return;
    const controller = new AbortController();
    api('/users/me', { signal: controller.signal }).then(updateUser).catch(error => {
      if (error.status === 403) expire();
      else if (error.name !== 'AbortError' && error.status !== 401) toast(error.message, 'error');
    });
    api('/cart', { signal: controller.signal }).then(setCart).catch(() => {});
    return () => controller.abort();
  }, [session?.token, toast, expire]);

  useEffect(() => {
    if (!session?.token) { setStreamState('offline'); return; }
    const controller = new AbortController();
    let timer;
    let retry = 1500;
    async function connect() {
      if (controller.signal.aborted) return;
      setStreamState('connecting');
      try {
        await streamOrders(session.token, {
          signal: controller.signal,
          onOpen: () => { retry = 1500; setStreamState('connected'); },
          onEvent: ({ event, data }) => {
            if (event !== 'order-status') return;
            setNotifications(current => [{ id: crypto.randomUUID(), message: data, time: new Date().toISOString() }, ...current].slice(0, 30));
            setOrderVersion(current => current + 1); toast(data);
          },
        });
      } catch (error) {
        if (error.status === 401 || error.status === 403) { expire(); return; }
        if (controller.signal.aborted) return;
      }
      if (!controller.signal.aborted) {
        setStreamState('reconnecting');
        timer = setTimeout(connect, retry);
        retry = Math.min(retry * 2, 30000);
      }
    }
    connect();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [session?.token, toast, expire]);

  async function addToCart(productId, quantity = 1) {
    const result = await api('/cart/items', { method: 'POST', body: { productId, quantity } });
    setCart(result); toast('Added to your bag.');
  }
  return <Store.Provider value={{ user: session?.user, token: session?.token, login, logout, updateUser, cart, setCart, refreshCart, addToCart, toast, notifications, clearNotifications: () => setNotifications([]), streamState, orderVersion }}>
    {children}
    <div className="toast-stack" aria-live="polite" aria-atomic="false">{toasts.map(item => <div role={item.type === 'error' ? 'alert' : 'status'} className={`toast ${item.type}`} key={item.id}>{item.message}<button aria-label="Dismiss message" onClick={() => setToasts(current => current.filter(t => t.id !== item.id))}>×</button></div>)}</div>
  </Store.Provider>;
}
export const useStore = () => useContext(Store);
