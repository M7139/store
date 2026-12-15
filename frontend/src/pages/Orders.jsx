import React, { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, CreditCard, Package, RefreshCw, Truck } from 'lucide-react';
import { api } from '../api';
import { date, Empty, ErrorBox, Modal, money, PageTitle, Resource, Status, useResource } from '../components';
import { useStore } from '../store';
import { AddressText } from './Cart';
import OrderPayment from '../OrderPayment';

export const statusTransitions = { PENDING: ['CONFIRMED', 'CANCELLED'], CONFIRMED: ['PROCESSING', 'CANCELLED'], PROCESSING: ['SHIPPED'], SHIPPED: ['DELIVERED'], DELIVERED: [], CANCELLED: [] };

function OrderDetail({ id }) {
  const { toast, orderVersion, streamState } = useStore();
  const [params] = useSearchParams();
  const stripeReturn = params.get('stripe');
  const order = useResource(signal => api(`/orders/me/${id}`, { signal }), [id, orderVersion]);
  const payment = useResource(async signal => {
    try {
      const value = await api(`/payments/orders/${id}`, { signal });
      // A success URL is only a prompt to check the provider, never proof of payment.
      if (stripeReturn === 'success' && value.paymentMethod === 'STRIPE' && value.status === 'PENDING') {
        return await api(`/payments/orders/${id}/stripe/refresh`, { method: 'POST', signal });
      }
      return value;
    } catch (error) { if (error.status === 404) return null; throw error; }
  }, [id, orderVersion, stripeReturn]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  async function cancel() {
    setBusy(true); setError(null);
    try { order.setData(await api(`/orders/me/${id}/cancel`, { method: 'PATCH' })); payment.reload(); setCancelling(false); toast('Order cancelled.'); } catch (error) { setError(error); } finally { setBusy(false); }
  }
  return <><Link to="/orders" className="back-link"><ArrowLeft size={15} /> All your orders</Link><Resource resource={order}>{data => <><PageTitle eyebrow="FOLLOW THE GOOD THINGS" title={`Order #${data.id}`} action={<button className="button secondary" onClick={() => { order.reload(); payment.reload(); }}><RefreshCw size={16} /> Refresh</button>}>Placed {date(data.createdAt)}</PageTitle><div className="order-detail-layout"><div><section className="card"><div className="panel-heading"><h2>A little closer to your door</h2><Status value={data.status} /></div>{data.status === 'CANCELLED' ? <p className="muted">This order was cancelled.</p> : <ol className="order-timeline">{['PENDING','CONFIRMED','PROCESSING','SHIPPED','DELIVERED'].map((status, index, all) => <li key={status} className={index <= all.indexOf(data.status) ? 'complete' : ''}><span>{index < all.indexOf(data.status) ? <Check size={14} /> : index + 1}</span><small>{status.charAt(0) + status.slice(1).toLowerCase()}</small></li>)}</ol>}<p className="small muted"><span className={`live-dot ${streamState === 'connected' ? 'online' : ''}`} />{streamState === 'connected' ? 'Listening for live order updates.' : 'Reconnecting to updates. You can refresh to check your order.'}</p></section><section className="card"><h2>Your everyday finds</h2>{data.items.map(item => <div className="order-line" key={item.id}><div><Link to={`/products/${item.productId}`}><strong>{item.productName}</strong></Link><p className="small muted">{item.quantity} × {money(item.price)}</p>{data.status === 'DELIVERED' && <Link to={`/products/${item.productId}#reviews`} className="text-button small">Leave a review <ArrowRight size={13} /></Link>}</div><strong>{money(item.subtotal)}</strong></div>)}<div className="summary-total"><span>Total</span><strong>{money(data.totalAmount)}</strong></div></section></div><aside><section className="card"><h2><Truck size={20} /> Delivery details</h2><AddressText address={data} /></section><OrderPayment order={data} payment={payment} />{['PENDING','CONFIRMED'].includes(data.status) && <button className="text-button danger-text" onClick={() => { setError(null); setCancelling(true); }}>Cancel order</button>}<ErrorBox error={error} /></aside></div>{cancelling && <Modal title={`Cancel order #${data.id}?`} onClose={() => setCancelling(false)}><p>Your items will be returned to stock. A completed Stripe test payment will be refunded. This order cannot be reopened.</p><ErrorBox error={error} /><div className="button-row"><button className="button danger" disabled={busy} onClick={cancel}>Cancel order</button><button className="button secondary" onClick={() => setCancelling(false)}>Keep order</button></div></Modal>}</>}</Resource></>;
}

function OrderList() {
  const { orderVersion } = useStore();
  const resource = useResource(signal => api('/orders/me', { signal }), [orderVersion]);
  return <><PageTitle eyebrow="LITTLE THINGS, ON THEIR WAY" title="Your orders." action={<button className="button secondary" onClick={resource.reload}><RefreshCw size={16} /> Refresh</button>}>Every favorite has a journey. Follow yours here.</PageTitle><Resource resource={resource}>{orders => orders.length ? <div className="orders-list">{[...orders].sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt)).map(order => <article className="card order-list-card" key={order.id}><div className="order-list-heading"><div><h2>Order #{order.id}</h2><p className="small muted">{date(order.createdAt)}</p></div><Status value={order.status} /></div><p className="muted">{order.items.map(item => `${item.productName} × ${item.quantity}`).join(' · ')}</p><div className="order-list-bottom"><strong>{money(order.totalAmount)}</strong><Link className="text-button" to={`/orders/${order.id}`}>View order <ArrowRight size={17} /></Link></div></article>)}</div> : <Empty icon={Package} title="Your first good thing is still ahead." action={<Link to="/shop" className="button">Find your favorites <ArrowRight size={16} /></Link>}>Once you place an order, you can follow it here.</Empty>}</Resource></>;
}
export default function Orders() {
  const { id } = useParams();
  return <div className="container page">{id ? <OrderDetail key={id} id={id} /> : <OrderList />}</div>;
}
