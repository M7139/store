import React, { useState } from 'react';
import { Link, NavLink, Route, Routes } from 'react-router-dom';
import { ArrowRight, CreditCard, ImagePlus, LayoutDashboard, ListChecks, Package, Pencil, Plus, RefreshCw, Search, Sparkles, Settings2, ShoppingBag, Tags, Trash2, Users } from 'lucide-react';
import { api } from '../api';
import ProductEditor from '../ProductEditor';
import { AiSettings } from '../ai';
import { paymentLabel } from '../payments';
import { date, Empty, ErrorBox, Field, Modal, money, PageTitle, ProductImage, Resource, Status, Submit, titleCase, useResource } from '../components';
import { useStore } from '../store';
import { statusTransitions } from './Orders';
import { AddressText } from './Cart';

function useMutation(reload) {
  const { toast } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  return { busy, error, clearError: () => setError(null), run: async (operation, message, after) => {
    setBusy(true); setError(null);
    try { await operation(); if (message) toast(message); reload?.(); after?.(); return true; } catch (error) { setError(error); return false; } finally { setBusy(false); }
  } };
}

function Dashboard() {
  const resource = useResource(async signal => {
    const [products, orders, users, payments] = await Promise.all(['/products/admin','/orders/admin','/users/admin','/payments/admin'].map(path => api(path, { signal })));
    return { products, orders, users, payments };
  }, []);
  return <><PageTitle eyebrow="THE BIG PICTURE" title="A good day in store." action={<button className="button secondary" onClick={resource.reload}><RefreshCw size={16} /> Refresh</button>}>A little overview of everything you’re growing.</PageTitle><Resource resource={resource}>{({ products, orders, users, payments }) => <><div className="stat-grid">{[[Package, products.length, 'Products in your catalog'], [ShoppingBag, orders.filter(o => !['DELIVERED','CANCELLED'].includes(o.status)).length, 'Orders in progress'], [Users, users.length, 'Registered customers & admins'], [CreditCard, money(payments.filter(p => p.status === 'PAID').reduce((sum,p) => sum + Number(p.amount),0)), 'Payments collected']].map(([Icon, value, label]) => <div className="stat-card" key={label}><Icon size={21} /><strong>{value}</strong><span>{label}</span></div>)}</div><div className="card"><div className="panel-heading"><h2>Recent orders</h2><Link className="text-button" to="/admin/orders">All orders <ArrowRight size={15} /></Link></div>{orders.length ? <div className="table-scroll"><table><thead><tr><th>Order</th><th>Placed</th><th>Status</th><th>Total</th></tr></thead><tbody>{[...orders].sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0,6).map(order => <tr key={order.id}><td>#{order.id}</td><td>{date(order.createdAt)}</td><td><Status value={order.status} /></td><td>{money(order.totalAmount)}</td></tr>)}</tbody></table></div> : <p className="muted">Your first order will appear here.</p>}</div><div className="card"><h2>A little stock check</h2>{products.some(p => p.stockQuantity < 5) ? products.filter(p => p.stockQuantity < 5).map(p => <div className="summary-row" key={p.id}><span>{p.name}</span><span className="status status-pending">{p.stockQuantity} left</span></div>) : <p className="muted">No products are running low on stock.</p>}</div></>}</Resource></>;
}

function ImageManager({ product, onClose, onSaved }) {
  const resource = useResource(signal => api(`/product-images/admin/product/${product.id}`, { signal }), [product.id]);
  const [deleting, setDeleting] = useState(null);
  const mutation = useMutation(() => { resource.reload(); onSaved(); });
  function upload(event) {
    event.preventDefault(); const form = event.currentTarget;
    const body = new FormData(form); body.append('productId', String(product.id));
    body.set('primaryImage', body.get('primaryImage') ? 'true' : 'false');
    mutation.run(() => api('/product-images/upload', { method: 'POST', body }), 'Image uploaded.', () => form.reset());
  }
  return <Modal title={`Images · ${product.name}`} onClose={onClose}><form onSubmit={upload}><Field label="Upload an image" name="file" type="file" accept="image/jpeg,image/png" required /><label className="checkbox-field"><input type="checkbox" name="primaryImage" /> Use as the primary image</label><Submit busy={mutation.busy}><ImagePlus size={16} /> Upload image</Submit></form><ErrorBox error={mutation.error} /><Resource resource={resource}>{images => images.length ? <div className="admin-image-grid">{images.map(image => <article key={image.id}><ProductImage src={image.imageUrl} name={product.name} /><button className="text-button small" disabled={mutation.busy || image.primaryImage} onClick={() => mutation.run(() => api(`/product-images/${image.id}/primary`, { method: 'PATCH' }), 'Primary image updated.')}>{image.primaryImage ? '✓ Primary image' : 'Make primary'}</button>{deleting === image.id ? <div className="button-row"><button disabled={mutation.busy} className="text-button danger-text small" onClick={() => mutation.run(() => api(`/product-images/${image.id}`, { method: 'DELETE' }), 'Image deleted.', () => setDeleting(null))}>Confirm delete</button><button className="text-button small" onClick={() => setDeleting(null)}>Keep</button></div> : <button className="text-button danger-text small" onClick={() => setDeleting(image.id)}>Delete image</button>}</article>)}</div> : <p className="muted">No images yet. Add the first one above.</p>}</Resource></Modal>;
}

function Products() {
  const resource = useResource(signal => api('/products/admin', { signal }), []);
  const categories = useResource(signal => api('/categories', { signal }), []);
  const mutation = useMutation(resource.reload);
  const [search, setSearch] = useState('');
  const [editor, setEditor] = useState(null);
  const [images, setImages] = useState(null);
  const [deleting, setDeleting] = useState(null);
  return <><PageTitle eyebrow="YOUR COLLECTION" title="Good things, managed." action={<button className="button" disabled={categories.loading || !!categories.error} onClick={() => setEditor({})}><Plus size={17} /> Add product</button>}>Keep the collection fresh and the shelves ready.</PageTitle><ErrorBox error={categories.error} retry={categories.reload} /><ErrorBox error={mutation.error} /><div className="admin-search search-input"><Search size={17} /><input aria-label="Filter products" placeholder="Find a product…" value={search} onChange={event => setSearch(event.target.value)} /></div><Resource resource={resource}>{products => { const filtered = products.filter(p => `${p.name} ${p.categoryName}`.toLowerCase().includes(search.toLowerCase())); return filtered.length ? <div className="card table-card"><div className="table-scroll"><table><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th><th>Manage</th></tr></thead><tbody>{filtered.map(p => <tr key={p.id}><td><div className="table-product"><ProductImage src={p.primaryImageUrl} name={p.name} /><strong>{p.name}</strong></div></td><td>{p.categoryName}</td><td className="nowrap">{money(p.price)}</td><td>{p.stockQuantity}</td><td><button className="status-toggle" disabled={mutation.busy} aria-label={`${p.active ? 'Deactivate' : 'Activate'} ${p.name}`} onClick={() => mutation.run(() => api(`/products/${p.id}/status?active=${!p.active}`, { method: 'PATCH' }), 'Product availability updated.')}><Status value={p.active ? 'ACTIVE' : 'INACTIVE'} /></button></td><td><div className="button-row"><button className="icon-button" aria-label={`Edit ${p.name}`} onClick={() => setEditor(p)}><Pencil size={16} /></button><button className="icon-button" aria-label={`Manage images for ${p.name}`} onClick={() => setImages(p)}><ImagePlus size={17} /></button><button className="icon-button danger-text" aria-label={`Delete ${p.name}`} onClick={() => { mutation.clearError(); setDeleting(p); }}><Trash2 size={16} /></button></div></td></tr>)}</tbody></table></div></div> : <Empty title={search ? 'No products match your search.' : 'Your collection starts here.'}>{search ? 'Try a different product name.' : 'Create a category, then add your first product.'}</Empty>; }}</Resource>{editor && <ProductEditor product={editor} categories={categories.data || []} onClose={() => setEditor(null)} onSaved={resource.reload} />}{images && <ImageManager product={images} onClose={() => setImages(null)} onSaved={resource.reload} />}{deleting && <Modal title={`Delete ${deleting.name}?`} onClose={() => setDeleting(null)}><p>This removes the product and its images. Consider deactivating it if you want to keep it for later.</p><ErrorBox error={mutation.error} /><button className="button danger" disabled={mutation.busy} onClick={() => mutation.run(() => api(`/products/${deleting.id}`, { method: 'DELETE' }), 'Product deleted.', () => setDeleting(null))}>Delete product</button></Modal>}</>;
}

function Categories() {
  const resource = useResource(signal => api('/categories', { signal }), []);
  const mutation = useMutation(resource.reload);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  function save(event) {
    event.preventDefault(); const values = Object.fromEntries(new FormData(event.currentTarget));
    mutation.run(() => api(editing.id ? `/categories/${editing.id}` : '/categories', { method: editing.id ? 'PUT' : 'POST', body: values }), 'Category saved.', () => setEditing(null));
  }
  return <><PageTitle eyebrow="A PLACE FOR EVERYTHING" title="Your categories." action={<button className="button" onClick={() => { mutation.clearError(); setEditing({}); }}><Plus size={17} /> Add category</button>} /><Resource resource={resource}>{data => data.length ? <div className="category-grid">{data.map(category => <article className="card" key={category.id}><Tags size={23} strokeWidth={1.3} /><h2>{category.name}</h2><p className="muted">{category.description || 'No description yet.'}</p><div className="button-row"><button className="text-button" onClick={() => { mutation.clearError(); setEditing(category); }}><Pencil size={14} /> Edit</button><button className="text-button danger-text" onClick={() => { mutation.clearError(); setDeleting(category); }}><Trash2 size={14} /> Delete</button></div></article>)}</div> : <Empty title="Let’s organize the good things.">Add your first category to get started.</Empty>}</Resource>{editing && <Modal title={editing.id ? 'Edit category' : 'Add a category'} onClose={() => setEditing(null)}><form onSubmit={save}><Field label="Category name" name="name" maxLength={100} defaultValue={editing.name} required /><Field label="Description" name="description" maxLength={500}><textarea rows={3} defaultValue={editing.description} /></Field><ErrorBox error={mutation.error} /><Submit busy={mutation.busy}>Save category</Submit></form></Modal>}{deleting && <Modal title={`Delete ${deleting.name}?`} onClose={() => setDeleting(null)}><p>A category can only be deleted when it has no products.</p><ErrorBox error={mutation.error} /><button className="button danger" disabled={mutation.busy} onClick={() => mutation.run(() => api(`/categories/${deleting.id}`, { method: 'DELETE' }), 'Category deleted.', () => setDeleting(null))}>Delete category</button></Modal>}</>;
}

function AdminOrders() {
  const { orderVersion } = useStore();
  const resource = useResource(signal => api('/orders/admin', { signal }), [orderVersion]);
  const mutation = useMutation(resource.reload);
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState(null);
  const [nextStatus, setNextStatus] = useState(null);
  function updateStatus() {
    mutation.run(async () => {
      const result = await api(`/orders/admin/${selected.id}/status`, { method: 'PATCH', body: { status: nextStatus } });
      setSelected(result);
    }, 'Order status updated.', () => setNextStatus(null));
  }
  return <><PageTitle eyebrow="FROM YOUR STORE TO THEIR DOOR" title="Every order, in order." action={<button className="button secondary" onClick={resource.reload}><RefreshCw size={16} /> Refresh</button>} /><Field label="Filter by status"><select value={filter} onChange={event => setFilter(event.target.value)}><option value="">All orders</option>{Object.keys(statusTransitions).map(status => <option key={status} value={status}>{titleCase(status)}</option>)}</select></Field><Resource resource={resource}>{data => { const filtered = data.filter(order => !filter || order.status === filter).sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt)); return filtered.length ? <div className="card table-card"><div className="table-scroll"><table><thead><tr><th>Order</th><th>Placed</th><th>Items</th><th>Total</th><th>Status</th><th>Manage</th></tr></thead><tbody>{filtered.map(order => <tr key={order.id}><td>#{order.id}</td><td>{date(order.createdAt)}</td><td>{order.items.reduce((sum,item) => sum + item.quantity,0)}</td><td className="nowrap">{money(order.totalAmount)}</td><td><Status value={order.status} /></td><td><button className="text-button" onClick={() => { mutation.clearError(); setNextStatus(null); setSelected(order); }}>View <ArrowRight size={14} /></button></td></tr>)}</tbody></table></div></div> : <Empty title="No orders to show yet.">New orders will appear here.</Empty>; }}</Resource>{selected && <Modal title={`Order #${selected.id}`} onClose={() => setSelected(null)}><div className="summary-row"><span>{date(selected.createdAt)}</span><Status value={selected.status} /></div><h3>Delivery address</h3><AddressText address={selected} /><h3>Items</h3>{selected.items.map(item => <div className="summary-row" key={item.id}><span>{item.productName} × {item.quantity}</span><strong>{money(item.subtotal)}</strong></div>)}<div className="summary-total"><span>Total</span><strong>{money(selected.totalAmount)}</strong></div>{statusTransitions[selected.status]?.length > 0 && <><p className="small muted">Confirmation requires a pending cash payment or a verified Stripe payment. Cancelling refunds a completed Stripe test payment.</p><Field label="Move order to"><select value={nextStatus || ''} onChange={event => { mutation.clearError(); setNextStatus(event.target.value); }}><option value="" disabled>Select next status</option>{statusTransitions[selected.status].map(status => <option key={status} value={status}>{titleCase(status)}</option>)}</select></Field><ErrorBox error={mutation.error} /><button className={`button ${nextStatus === 'CANCELLED' ? 'danger' : ''}`} disabled={mutation.busy || !nextStatus} onClick={updateStatus}>{mutation.busy ? 'Updating…' : nextStatus === 'CANCELLED' ? 'Confirm cancellation' : 'Update status'}</button></>}</Modal>}</>;
}

function Customers() {
  const resource = useResource(signal => api('/users/admin', { signal }), []);
  const mutation = useMutation(resource.reload);
  const { user } = useStore();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  return <><PageTitle eyebrow="THE PEOPLE BEHIND THE ORDERS" title="Your community." /><div className="admin-search search-input"><Search size={17} /><input aria-label="Search users" placeholder="Find a name or email…" value={search} onChange={event => setSearch(event.target.value)} /></div><Resource resource={resource}>{data => { const filtered = data.filter(u => `${u.firstName} ${u.lastName} ${u.email}`.toLowerCase().includes(search.toLowerCase())); return filtered.length ? <div className="card table-card"><div className="table-scroll"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Verified</th><th>Status</th><th>Manage</th></tr></thead><tbody>{filtered.map(u => <tr key={u.id}><td><strong>{u.firstName} {u.lastName}</strong></td><td>{u.email}</td><td>{titleCase(u.role)}</td><td>{u.verified ? 'Yes' : 'No'}</td><td><Status value={u.status} /></td><td><button className="text-button" disabled={u.id === user.id} onClick={() => { mutation.clearError(); setSelected(u); }}>{u.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}</button></td></tr>)}</tbody></table></div></div> : <Empty title="No matching users." />; }}</Resource>{selected && <Modal title={`${selected.status === 'ACTIVE' ? 'Deactivate' : 'Activate'} ${selected.firstName}?`} onClose={() => setSelected(null)}><p>{selected.status === 'ACTIVE' ? 'This user will no longer be able to access their account while inactive.' : 'This user will be able to access their account again.'}</p><ErrorBox error={mutation.error} /><button className="button" disabled={mutation.busy} onClick={() => mutation.run(() => api(`/users/admin/${selected.id}/status`, { method: 'PATCH', body: { status: selected.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' } }), 'User status updated.', () => setSelected(null))}>Confirm change</button></Modal>}</>;
}

function Payments() {
  const resource = useResource(signal => api('/payments/admin', { signal }), []);
  const [filter, setFilter] = useState('');
  return <><PageTitle eyebrow="KEEPING THINGS BALANCED" title="Payments, at a glance." action={<button className="button secondary" onClick={resource.reload}><RefreshCw size={16} /> Refresh</button>} /><Field label="Payment status"><select value={filter} onChange={event => setFilter(event.target.value)}><option value="">All payments</option>{['PENDING','PAID','FAILED','REFUNDED','CANCELLED'].map(status => <option key={status} value={status}>{titleCase(status)}</option>)}</select></Field><Resource resource={resource}>{data => { const filtered = data.filter(p => !filter || p.status === filter); return filtered.length ? <div className="card table-card"><div className="table-scroll"><table><thead><tr><th>Payment</th><th>Order</th><th>Amount</th><th>Method</th><th>Status</th><th>Created</th></tr></thead><tbody>{filtered.map(p => <tr key={p.id}><td>#{p.id}</td><td>#{p.orderId}</td><td className="nowrap">{money(p.amount)}</td><td>{paymentLabel(p.paymentMethod)}</td><td><Status value={p.status} /></td><td>{date(p.createdAt)}</td></tr>)}</tbody></table></div></div> : <Empty title="No payments to show." />; }}</Resource></>;
}

function AuditLogs() {
  const resource = useResource(signal => api('/audit-logs', { signal }), []);
  const [search, setSearch] = useState('');
  return <><PageTitle eyebrow="THE DETAILS THAT MATTER" title="Store activity." action={<button className="button secondary" onClick={resource.reload}><RefreshCw size={16} /> Refresh</button>} /><div className="admin-search search-input"><Search size={17} /><input aria-label="Filter audit logs" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search actions or descriptions…" /></div><Resource resource={resource}>{data => { const filtered = data.filter(log => `${log.action} ${log.description} ${log.userId}`.toLowerCase().includes(search.toLowerCase())).sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt)); return filtered.length ? <div className="card table-card"><div className="table-scroll"><table><thead><tr><th>When</th><th>User</th><th>Action</th><th>Description</th></tr></thead><tbody>{filtered.map(log => <tr key={log.id}><td className="nowrap">{date(log.createdAt)}</td><td>{log.userId ? `#${log.userId}` : 'System'}</td><td><span className="audit-action">{titleCase(log.action)}</span></td><td>{log.description}</td></tr>)}</tbody></table></div></div> : <Empty title="A quiet moment in the store.">Activity will appear here as things happen.</Empty>; }}</Resource></>;
}

export default function Admin() {
  return <div className="admin-shell"><aside className="admin-sidebar"><Link to="/admin" className="admin-brand"><Settings2 size={19} /> Store studio</Link><p className="eyebrow">MAKE GOOD THINGS HAPPEN</p><nav aria-label="Store management">{[['', LayoutDashboard, 'Overview'],['products',Package,'Products'],['categories',Tags,'Categories'],['orders',ShoppingBag,'Orders'],['users',Users,'Users'],['payments',CreditCard,'Payments'],['activity',ListChecks,'Activity'],['ai',Sparkles,'AI studio']].map(([path,Icon,label]) => <NavLink key={path} to={`/admin${path ? `/${path}` : ''}`} end={!path}><Icon size={18} />{label}</NavLink>)}</nav><Link className="back-link" to="/shop">Back to the storefront <ArrowRight size={14} /></Link></aside><div className="admin-content"><Routes><Route index element={<Dashboard />} /><Route path="products" element={<Products />} /><Route path="categories" element={<Categories />} /><Route path="orders" element={<AdminOrders />} /><Route path="users" element={<Customers />} /><Route path="payments" element={<Payments />} /><Route path="activity" element={<AuditLogs />} /><Route path="ai" element={<AiSettings />} /><Route path="*" element={<Empty title="Page not found" action={<Link className="button" to="/admin">Store overview</Link>} />} /></Routes></div></div>;
}
