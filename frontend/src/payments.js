import { api } from './api';

export const paymentLabel = (method) => method === 'STRIPE' ? 'Card · Stripe test' : 'Cash on delivery';
export const testAmount = (bhd, options) => new Intl.NumberFormat('en-US', {
  style: 'currency', currency: options?.stripeCurrency || 'USD',
}).format(Number(bhd) * Number(options?.usdPerBhd || 0));

export async function redirectToStripe(orderId) {
  const session = await api(`/payments/orders/${orderId}/stripe/checkout`, { method: 'POST' });
  // A previously paid session is reconciled by the server and needs no redirect.
  if (!session.url) return false;
  const url = new URL(session.url);
  if (url.protocol !== 'https:' || url.hostname !== 'checkout.stripe.com') {
    throw new Error('The payment link could not be verified. Please retry from your order.');
  }
  window.location.assign(url.href);
  return true;
}
