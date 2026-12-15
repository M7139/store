import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CreditCard, RefreshCw } from 'lucide-react';
import { api } from './api';
import { ErrorBox, money, Resource, Status, useResource } from './components';
import { paymentLabel, redirectToStripe, testAmount } from './payments';
import { useStore } from './store';

export default function OrderPayment({ order, payment }) {
  const { toast } = useStore();
  const [params] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const options = useResource(signal => api('/payments/options', { signal }), []);

  async function cash() {
    setBusy(true); setError(null);
    try {
      payment.setData(await api(`/payments/orders/${order.id}`, { method: 'POST', body: { paymentMethod: 'CASH_ON_DELIVERY' } }));
      toast('Cash on delivery is set up for your order.');
    } catch (error) { setError(error); payment.reload(); } finally { setBusy(false); }
  }
  async function card() {
    setBusy(true); setError(null);
    let leaving = false;
    try { leaving = await redirectToStripe(order.id); if (!leaving) payment.reload(); }
    catch (error) { setError(error); } finally { if (!leaving) setBusy(false); }
  }
  async function refresh() {
    setBusy(true); setError(null);
    try {
      const result = await api(`/payments/orders/${order.id}/stripe/refresh`, { method: 'POST' });
      payment.setData(result);
      toast(result.status === 'PAID' ? 'Your Stripe test payment is confirmed.' : 'Stripe has not confirmed a successful payment yet.');
    } catch (error) { setError(error); } finally { setBusy(false); }
  }

  return <section className="card"><h2><CreditCard size={20} /> Payment</h2>
    {params.get('stripe') === 'cancelled' && order.status === 'PENDING' && <p className="small muted">Checkout was closed. Your order is saved; you can resume payment below.</p>}
    <Resource resource={payment}>{value => value ? <>
      <p>{paymentLabel(value.paymentMethod)}</p>
      <div className="summary-row"><strong>{money(value.amount)}</strong><Status value={value.status} /></div>
      {value.paymentMethod === 'STRIPE' ? <>
        {value.stripeAmount != null && <p className="test-payment-note">Test amount: {new Intl.NumberFormat('en-US', { style: 'currency', currency: value.stripeCurrency || 'USD' }).format(value.stripeAmount)} USD. No real money is charged.</p>}
        <p className="small muted">{value.status === 'PAID' ? 'Stripe has verified this test payment. Your order is ready for confirmation.' : value.status === 'REFUNDED' ? 'The test payment was refunded when your order was cancelled.' : value.status === 'CANCELLED' ? 'This test checkout was cancelled.' : 'Payment is awaiting confirmation from Stripe.'}</p>
        {value.status === 'PENDING' && order.status === 'PENDING' && <div className="payment-actions"><button className="button full-width" disabled={busy || !options.data?.stripeEnabled} onClick={card}>Resume Stripe test checkout</button><button className="button secondary full-width" disabled={busy} onClick={refresh}><RefreshCw size={15} /> Check payment status</button></div>}
      </> : <p className="small muted">{value.status === 'PENDING' ? 'Payment is collected when your order arrives.' : 'Updated with your order status.'}</p>}
    </> : order.status === 'PENDING' ? <>
      <p className="muted">Your order is saved. Complete payment setup so it can be confirmed.</p>
      <div className="payment-actions"><button className="button full-width" disabled={busy} onClick={cash}>Set up cash on delivery</button>
        <button className="button secondary full-width" disabled={busy || !options.data?.stripeEnabled} onClick={card}>Pay by card · Stripe test</button></div>
      {options.data?.stripeEnabled && <p className="test-payment-note">USD demo checkout: {testAmount(order.totalAmount, options.data)} at 1 BHD = {options.data.usdPerBhd} USD.</p>}
    </> : <p className="muted">No payment is attached to this order.</p>}</Resource>
    <ErrorBox error={error} /><ErrorBox error={options.error} retry={options.reload} />
  </section>;
}
