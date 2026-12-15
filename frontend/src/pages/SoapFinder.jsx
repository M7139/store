import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Leaf, ShoppingBag, Sparkles } from 'lucide-react';
import { api } from '../api';
import { Empty, ErrorBox, Field, money, PageTitle, ProductImage, Submit, useResource } from '../components';
import { useStore } from '../store';

const examples = ['A floral gift under 10 BHD', 'A fresh liquid hand wash for my kitchen', 'An earthy soap and something to keep it in'];
export default function SoapFinder() {
  const status = useResource(signal => api('/ai/status', { signal }), []);
  const categories = useResource(signal => api('/categories', { signal }), []);
  const { user, addToCart, toast } = useStore();
  const [prompt, setPrompt] = useState('');
  const [budget, setBudget] = useState('');
  const [category, setCategory] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(null);
  const [error, setError] = useState(null);
  async function find(event) {
    event.preventDefault(); setBusy(true); setError(null); setResult(null);
    try { setResult(await api('/ai/finder', { method: 'POST', body: { prompt, maximumBudget: budget ? Number(budget) : null, categoryId: category ? Number(category) : null } })); }
    catch (error) { setError(error.status === 429 ? "Soap Finder is temporarily unavailable. Please try again later." : error); } finally { setBusy(false); }
  }
  async function add(id) {
    setAdding(id);
    try { await addToCart(id); } catch (error) { toast(error.message,'error'); } finally { setAdding(null); }
  }
  return <div className="container page"><PageTitle eyebrow="A LITTLE GUIDANCE, JUST FOR YOU" title="Find your kind of good.">Tell us what you love. We’ll help you find a little everyday favorite.</PageTitle>
    <div className="finder-layout"><section className="card finder-composer"><span className="ai-emblem"><Leaf size={28} strokeWidth={1.2} /></span><h2>Your personal Soap Finder</h2><p className="small muted">Looking for a gift, a new scent, or a sink-side essential? Start with a few words.</p>
      {!status.data?.connected && !status.loading && !status.error && <div className="ai-setup-note"><p>The demo’s ChatGPT connection is not ready yet.</p>{user?.role === 'ADMIN' ? <Link className="text-button" to="/admin/ai">Connect ChatGPT in AI settings <ArrowRight size={14} /></Link> : <p className="small muted">Ask the demo administrator to connect it, or browse the collection while you wait.</p>}</div>}
      <form onSubmit={find}><Field label="What are you looking for?" value={prompt} required maxLength={1000} onChange={event => setPrompt(event.target.value)}><textarea rows={4} placeholder="A floral gift for someone special, under 10 BHD…" /></Field><div className="finder-examples">{examples.map(example => <button type="button" key={example} onClick={() => { setPrompt(example); setBudget(example.includes('10 BHD') ? '10' : ''); setCategory(''); }}>{example}</button>)}</div><div className="field-row"><Field label="Maximum price per product (BHD)" type="number" min="0.01" max="999999.99" step="0.01" value={budget} onChange={event => setBudget(event.target.value)} placeholder="Optional" /><Field label="Category" value={category} onChange={event => setCategory(event.target.value)}><select><option value="">Any category</option>{categories.data?.filter(category=>category.active!==false).map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></Field></div><Submit busy={busy} disabled={busy || !status.data?.connected}><Sparkles size={16} />{busy ? 'Finding your favorites…' : 'Find my soaps'}</Submit></form>
      <ErrorBox error={error} /><ErrorBox error={status.error} retry={status.reload} /><ErrorBox error={categories.error} retry={categories.reload} /><p className="small muted spaced-top">Suggestions use current catalog descriptions, prices, and stock. This local demo uses the ChatGPT plan connected by its administrator.</p>
    </section><aside className="finder-aside"><span className="finder-flower" aria-hidden="true">✳</span><p className="eyebrow">THOUGHTFUL LITTLE DISCOVERIES</p><h2>Good things.<br /><em>A little closer.</em></h2><p>Choose your scents.<br />Set your budget.<br />Find a new favorite.</p><Link className="text-button" to="/shop">Or explore the collection <ArrowRight size={15} /></Link></aside></div>
    {result && <section className="finder-results" aria-live="polite"><div className="section-heading"><div><p className="eyebrow">CHOSEN FROM THE COLLECTION</p><h2>A few things you might love</h2></div></div><p className="finder-summary">{result.summary}</p>{result.recommendations.length ? <div className="finder-picks">{result.recommendations.map(({ product, reason }) => <article className="card finder-pick" key={product.id}><Link to={`/products/${product.id}`}><ProductImage src={product.primaryImageUrl} name={product.name} /></Link><div className="finder-pick-copy"><p className="product-category">{product.categoryName}</p><h3><Link to={`/products/${product.id}`}>{product.name}</Link></h3><strong>{money(product.price)}</strong><p>{reason}</p><div className="button-row"><Link className="text-button" to={`/products/${product.id}`}>View product <ArrowRight size={14} /></Link><button className="button secondary" disabled={adding===product.id} onClick={() => add(product.id)}><ShoppingBag size={15} />{adding===product.id ? 'Adding…' : 'Add to bag'}</button></div></div></article>)}</div> : <Empty title="A different little discovery awaits." action={<Link className="button secondary" to="/shop">Browse all products</Link>}>Try adjusting your preferences or price limit.</Empty>}</section>}
  </div>;
}
