import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, CreditCard, LockKeyhole, Minus, Plus, ShoppingBag, Trash2, Truck } from 'lucide-react';
import { api } from '../api';
import { Empty, ErrorBox, Field, money, PageTitle, ProductImage, Resource, Submit, useResource } from '../components';
import { useStore } from '../store';
import { paymentLabel, redirectToStripe, testAmount } from '../payments';

export function AddressForm({ initial = {}, onSave, busy = false, error, submitLabel = 'Save delivery address' }) {
  return <form onSubmit={event => { event.preventDefault(); onSave(Object.fromEntries(new FormData(event.currentTarget))); }}>
    <div className="field-row"><Field label="House / building" name="house" defaultValue={initial.house} maxLength={20} required /><Field label="Road" name="road" defaultValue={initial.road} maxLength={20} required /></div>
    <div className="field-row"><Field label="Block" name="block" defaultValue={initial.block} maxLength={20} required /><Field label="Area (optional)" name="area" defaultValue={initial.area} maxLength={100} /></div>
    <Field label="Phone number" name="phoneNumber" type="tel" autoComplete="tel" defaultValue={initial.phoneNumber} maxLength={20} required />
    <ErrorBox error={error} /><Submit busy={busy}>{submitLabel} <Check size={16} /></Submit>
  </form>;
}

export function AddressText({ address }) {
  return <address>House {address.house}, Road {address.road}<br />Block {address.block}{address.area ? `, ${address.area}` : ''}<br />{address.phoneNumber}</address>;
}

export default function Cart({ checkout = false }) {
  const { setCart, toast } = useStore();
  const navigate = useNavigate();
  const cart = useResource(signal => api('/cart', { signal }), []);
  const address = useResource(async signal => {
    try { return await api('/addresses/me', { signal }); } catch (error) { if (error.status === 404) return null; throw error; }
  }, []);
  const [busy, setBusy] = useState(false);
  const [changing, setChanging] = useState(false);
  const [error, setError] = useState(null);
  const [addressError, setAddressError] = useState(null);
  const [addressBusy, setAddressBusy] = useState(false);
  const [editingAddress, setEditingAddress] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('CASH_ON_DELIVERY');
  const options = useResource(signal => checkout ? api('/payments/options', { signal }) : Promise.resolve(null), [checkout]);

  async function change(path, method, body) {
    setChanging(true); setError(null);
    try {
      const result = await api(path, { method, body });
      if (method === 'DELETE' && path === '/cart') { cart.setData({ items: [], total: 0 }); setCart({ items: [], total: 0 }); }
      else { cart.setData(result); setCart(result); }
      setConfirmClear(false);
    } catch (error) { setError(error); } finally { setChanging(false); }
  }
  async function saveAddress(values) {
    setAddressBusy(true); setAddressError(null);
    try {
      const result = await api('/addresses/me', { method: address.data ? 'PUT' : 'POST', body: values });
      address.setData(result); setEditingAddress(false); toast('Delivery address saved.');
    } catch (error) { setAddressError(error); } finally { setAddressBusy(false); }
  }
  async function placeOrder() {
    if (busy) return;
    setBusy(true); setError(null);
    let order;
    let redirecting = false;
    try {
      order = await api('/orders/checkout', { method: 'POST' });
      setCart({ items: [], total: 0 });
      // A payment failure must never send the customer back through checkout.
      // The saved order screen provides the independent payment retry.
      if (paymentMethod === 'STRIPE') {
        redirecting = await redirectToStripe(order.id);
        if (redirecting) return;
      } else {
        await api(`/payments/orders/${order.id}`, { method: 'POST', body: { paymentMethod: 'CASH_ON_DELIVERY' } });
      }
      toast(`Order #${order.id} is placed. A little good is on its way.`);
      navigate(`/orders/${order.id}`, { replace: true });
    } catch (error) {
      if (order) {
        toast('Your order was created, but payment setup needs another try. Continue from your order page.', 'error');
        navigate(`/orders/${order.id}?payment=${paymentMethod === 'STRIPE' ? 'stripe' : 'cash'}`, { replace: true });
      } else setError(error);
    } finally { if (!redirecting) setBusy(false); }
  }
  const itemCount = cart.data?.items.reduce((sum, item) => sum + item.quantity, 0) || 0;
  return <div className="container page"><Link to={checkout ? '/cart' : '/shop'} className="back-link"><ArrowLeft size={15} />{checkout ? 'Back to your bag' : 'Keep discovering'}</Link><PageTitle eyebrow={checkout ? 'ONE LAST LITTLE STEP' : 'YOUR EVERYDAY FINDS'} title={checkout ? 'Make it yours.' : 'Your shopping bag.'}>{checkout ? 'Check your details. We’ll take it from here.' : 'Good choices. Let’s bring them home.'}</PageTitle><Resource resource={cart}>{data => !data.items.length ? <Empty icon={ShoppingBag} title="Your bag is waiting for a little joy." action={<Link to="/shop" className="button">Explore the collection <ArrowRight size={16} /></Link>}>Find something that makes your everyday better.</Empty> : <div className="checkout-layout"><div>
    {checkout && <section className="card delivery-card"><div className="panel-heading"><h2><span className="step-number">1</span> Where should we deliver?</h2>{address.data && <button className="text-button" onClick={() => setEditingAddress(!editingAddress)}>{editingAddress ? 'Cancel' : 'Edit address'}</button>}</div><Resource resource={address}>{value => value && !editingAddress ? <AddressText address={value} /> : <AddressForm initial={value || {}} key={value?.id || 'new'} onSave={saveAddress} busy={addressBusy} error={addressError} />}</Resource></section>}
    <section className="card"><div className="panel-heading"><h2>{checkout && <span className="step-number">2</span>}{checkout ? 'Your everyday finds' : `${itemCount} ${itemCount === 1 ? 'item' : 'items'} in your bag`}</h2>{!checkout && <button className="text-button muted" disabled={changing} onClick={() => setConfirmClear(true)}>Clear bag</button>}</div>{confirmClear && <div className="confirm-inline"><p>Remove everything from your bag?</p><button className="button danger" disabled={changing} onClick={() => change('/cart', 'DELETE')}>Yes, clear bag</button><button className="button secondary" onClick={() => setConfirmClear(false)}>Keep items</button></div>}
      {data.items.map(item => <article className="cart-item" key={item.id}><Link to={`/products/${item.productId}`}><ProductImage src={item.primaryImageUrl} name={item.productName} /></Link><div className="cart-item-info"><Link to={`/products/${item.productId}`}><h3>{item.productName}</h3></Link><p className="muted small">{money(item.price)} each</p>{checkout ? <span className="small">Quantity: {item.quantity}</span> : <div className="quantity-control"><button disabled={changing || item.quantity <= 1} aria-label={`Decrease ${item.productName} quantity`} onClick={() => change(`/cart/items/${item.id}`, 'PATCH', { quantity: item.quantity - 1 })}><Minus size={13} /></button><span>{item.quantity}</span><button disabled={changing} aria-label={`Increase ${item.productName} quantity`} onClick={() => change(`/cart/items/${item.id}`, 'PATCH', { quantity: item.quantity + 1 })}><Plus size={13} /></button></div>}</div><div className="cart-item-total"><strong>{money(item.subtotal)}</strong>{!checkout && <button className="icon-button" disabled={changing} aria-label={`Remove ${item.productName}`} onClick={() => change(`/cart/items/${item.id}`, 'DELETE')}><Trash2 size={16} /></button>}</div></article>)}
    </section>{checkout && <section className="card"><h2><span className="step-number">3</span> A simple way to pay</h2><fieldset className="payment-methods"><legend className="sr-only">Payment method</legend><label className={`payment-option ${paymentMethod === 'CASH_ON_DELIVERY' ? 'chosen' : ''}`}><input type="radio" name="paymentMethod" value="CASH_ON_DELIVERY" checked={paymentMethod === 'CASH_ON_DELIVERY'} onChange={() => setPaymentMethod('CASH_ON_DELIVERY')} /><div><strong>Cash on delivery</strong><p className="muted small">Pay {money(data.total)} when your order arrives.</p></div><Truck size={23} /></label><label className={`payment-option ${paymentMethod === 'STRIPE' ? 'chosen' : ''}`}><input type="radio" name="paymentMethod" value="STRIPE" checked={paymentMethod === 'STRIPE'} disabled={!options.data?.stripeEnabled} onChange={() => setPaymentMethod('STRIPE')} /><div><strong>Card · Stripe test</strong><p className="muted small">{options.data?.stripeEnabled ? `${testAmount(data.total, options.data)} USD test payment. No real money is charged.` : 'Card testing is currently unavailable.'}</p></div><CreditCard size={23} /></label></fieldset>{options.data?.stripeEnabled && <p className="test-payment-note">Stripe testing uses USD at a demo rate of 1 BHD = {options.data.usdPerBhd} USD. Your order stays priced in BHD.</p>}<ErrorBox error={options.error} retry={options.reload} /></section>}</div>
    <aside className="order-summary card"><p className="eyebrow">THE GOOD THINGS ADD UP</p><h2>Order summary</h2><div className="summary-row"><span>Subtotal ({itemCount} items)</span><span>{money(data.total)}</span></div><div className="summary-row"><span>Payment</span><span>{paymentLabel(paymentMethod)}</span></div><div className="summary-total"><span>Total</span><strong>{money(data.total)}</strong></div>{paymentMethod === 'STRIPE' && <p className="test-payment-note">Stripe test checkout: {testAmount(data.total, options.data)} USD. No real charge.</p>}<ErrorBox error={error} />{checkout ? <button className="button full-width" disabled={busy || changing || !address.data || address.loading || !!address.error || editingAddress || (paymentMethod === 'STRIPE' && !options.data?.stripeEnabled)} onClick={placeOrder}>{busy ? 'Preparing your order…' : paymentMethod === 'STRIPE' ? 'Continue to Stripe test' : 'Place your order'} <ArrowRight size={17} /></button> : <Link className={`button full-width ${changing ? 'disabled' : ''}`} to="/checkout">Continue to checkout <ArrowRight size={17} /></Link>}{checkout && (!address.data || editingAddress) && <p className="small muted">Save your delivery address to place your order.</p>}<p className="summary-note"><LockKeyhole size={14} /> Your account. Your order. All in one place.</p></aside>
  </div>}</Resource>{!checkout && <ErrorBox error={error} />}</div>;
}
