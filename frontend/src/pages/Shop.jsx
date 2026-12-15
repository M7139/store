import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, Leaf, Minus, Package, Plus, Search, ShoppingBag, SlidersHorizontal, Star, Truck } from 'lucide-react';
import { api } from '../api';
import { Empty, ErrorBox, Field, money, ProductImage, Resource, Submit, useResource } from '../components';
import { useStore } from '../store';

function Hero() {
  return <section className="hero"><div className="hero-copy"><p className="eyebrow"><span className="tiny-line" /> THE EVERYDAY, ELEVATED</p><h1>Good things.<br /><em>Simple pleasures.</em></h1><p>A thoughtful collection for the moments<br className="desktop-only" /> that make your day a little better.</p><Link to="/shop" className="button">Find your everyday favorite <ArrowRight size={17} /></Link><div className="hero-caption"><span className="small-leaf"><Leaf size={17} /></span> A little discovery. A lot to love.</div></div><div className="hero-art" aria-hidden="true"><div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" /><span className="art-kicker">THE ART OF EVERYDAY</span><div className="art-plinth" /><div className="art-bottle"><div className="bottle-cap" /><div className="bottle-neck" /><div className="bottle-body"><div className="bottle-label"><span>sedar.</span><i>the everyday edit</i><div className="label-leaf">✳</div><small>SIMPLY GOOD.</small></div></div></div><div className="art-box"><span>sedar.</span><small>A LITTLE<br />EVERYDAY JOY</small></div><div className="art-soap" /><svg className="art-stem" viewBox="0 0 160 300" fill="none"><path d="M70 300Q140 150 78 15" stroke="#536a48" strokeWidth="4" />{[[86,45,-30],[96,85,35],[104,125,-30],[103,160,30],[98,200,-25]].map(([x,y,r],i)=><ellipse key={i} cx={x+(i%2?20:-20)} cy={y} rx="12" ry="34" fill={i%2?'#829572':'#5d775a'} transform={`rotate(${r} ${x+(i%2?20:-20)} ${y})`} />)}</svg><span className="art-seal">thoughtfully<br /><b>chosen</b><Leaf size={18} /></span><span className="art-footnote">Small details. Beautiful days.</span></div></section>;
}

function ProductCard({ product }) {
  const { user, addToCart, toast } = useStore();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  async function add() {
    if (!user) { navigate('/login', { state: { from: `/products/${product.id}` } }); return; }
    setBusy(true);
    try { await addToCart(product.id); } catch (error) { toast(error.message, 'error'); } finally { setBusy(false); }
  }
  return <article className="product-card"><Link className="product-card-image" to={`/products/${product.id}`}><ProductImage src={product.primaryImageUrl} name={product.name} altText={product.imageAltText} />{product.stockQuantity === 0 && <span className="sold-out">Sold out</span>}<span className="view-product">Take a closer look <ArrowUpRightIcon /></span></Link><div className="product-card-meta"><div><p className="product-category">{product.categoryName || 'The collection'}</p><Link to={`/products/${product.id}`}><h3>{product.name}</h3></Link><p className="product-price">{money(product.price)}</p></div><button className="add-bag" disabled={busy || product.stockQuantity === 0} aria-label={`Add ${product.name} to bag`} onClick={add}>{busy ? '…' : <Plus size={19} />}</button></div></article>;
}
function ArrowUpRightIcon() { return <ArrowRight size={16} style={{ transform: 'rotate(-35deg)' }} />; }

export function Catalog({ home = false }) {
  const [params, setParams] = useSearchParams();
  const search = params.get('search') || '';
  const categoryId = params.get('categoryId') || '';
  const sort = params.get('sort') || 'name,asc';
  const page = Math.max(0, Number(params.get('page')) || 0);
  const [draft, setDraft] = useState(search);
  const searchRef = useRef(null);
  useEffect(() => setDraft(search), [search]);
  useEffect(() => { if (params.get('focus') === 'search') searchRef.current?.focus(); }, [params]);
  const categories = useResource(signal => api('/categories', { signal }), []);
  const products = useResource(signal => {
    const query = new URLSearchParams({ page: String(page), size: home ? '8' : '12', sort });
    if (search) query.set('search', search);
    if (categoryId) query.set('categoryId', categoryId);
    return api(`/products?${query}`, { signal });
  }, [search, categoryId, sort, page, home]);
  function filter(key, value) { const next = new URLSearchParams(params); next.delete('page'); next.delete('focus'); value ? next.set(key, value) : next.delete(key); setParams(next); }
  return <><div className="container">{home ? <Hero /> : <div className="collection-heading"><p className="eyebrow">A LITTLE SOMETHING FOR YOU</p><h1>The everyday collection<span>.</span></h1><p>Explore good things. Find your favorites. Make them yours.</p></div>}
    {home && <div className="benefit-strip"><span><Leaf size={20} /> Thoughtfully chosen</span><span><ShoppingBag size={20} /> Everyday favorites</span><span><Truck size={21} /> Pay at your doorstep</span><span><Package size={20} /> Follow every order</span></div>}
    <section className="collection-section" id="collection"><div className="section-heading"><div><p className="eyebrow">{home ? 'YOUR NEXT LITTLE DISCOVERY' : 'FIND SOMETHING GOOD'}</p><h2>{home ? 'Meet your new favorites' : 'Shop the collection'}</h2></div>{home && <Link to="/shop" className="text-button">Explore everything <ArrowRight size={17} /></Link>}</div>
      <div className="catalog-toolbar"><form className="search-input" onSubmit={event => { event.preventDefault(); filter('search', draft.trim()); }} role="search"><Search size={18} /><input ref={searchRef} aria-label="Search products" placeholder="Find your favorite…" value={draft} onChange={event => setDraft(event.target.value)} /><button type="submit" aria-label="Submit search"><ArrowRight size={17} /></button></form><label className="sort-select"><SlidersHorizontal size={16} /><span className="sr-only">Sort products</span><select value={sort} onChange={event => filter('sort', event.target.value)}><option value="name,asc">Name: A to Z</option><option value="name,desc">Name: Z to A</option><option value="price,asc">Price: low to high</option><option value="price,desc">Price: high to low</option></select></label></div>
      <div className="category-tabs" aria-label="Product categories"><button className={!categoryId ? 'selected' : ''} onClick={() => filter('categoryId', '')}>All favorites</button>{categories.data?.map(category => <button key={category.id} className={categoryId === String(category.id) ? 'selected' : ''} onClick={() => filter('categoryId', String(category.id))}>{category.name}</button>)}</div>{categories.error && <ErrorBox error={categories.error} retry={categories.reload} />}
      {search && <p className="search-summary">Results for “{search}” <button className="text-button" onClick={() => filter('search', '')}>Clear search ×</button></p>}
      <Resource resource={products}>{data => <>{data.content.length ? <><p className="result-count">{data.totalElements} good {data.totalElements === 1 ? 'thing' : 'things'} to discover</p><div className="product-grid">{data.content.map(product => <ProductCard key={product.id} product={product} />)}</div>{data.totalPages > 1 && <div className="pagination"><button className="button secondary" disabled={page === 0} onClick={() => { const next = new URLSearchParams(params); next.set('page', String(page - 1)); setParams(next); }}><ChevronLeft size={16} /> Previous</button><span>Page {page + 1} of {data.totalPages}</span><button className="button secondary" disabled={page + 1 >= data.totalPages} onClick={() => { const next = new URLSearchParams(params); next.set('page', String(page + 1)); setParams(next); }}>Next <ChevronRight size={16} /></button></div>}</> : <Empty title={search || categoryId ? 'No matches just yet.' : 'Good things are on their way.'} action={(search || categoryId) && <button className="button secondary" onClick={() => setParams({})}>Clear filters</button>}>{search || categoryId ? 'Try another search or explore a different category.' : 'The collection is waiting for its first products. Check back soon.'}</Empty>}</>}</Resource>
    </section>{home && <section className="editorial-banner"><div className="editorial-flower" aria-hidden="true">✳</div><div><p className="eyebrow">LIFE’S LITTLE PLEASURES</p><h2>Every day deserves<br /><em>something good.</em></h2><p>There’s joy in finding just the right thing.</p></div><Link to="/shop" className="button secondary">Discover the collection <ArrowRight size={17} /></Link></section>}</div></>;
}

export function ProductDetail() {
  const { id } = useParams();
  const { user, addToCart, toast } = useStore();
  const navigate = useNavigate();
  const [quantity, setQuantity] = useState(1);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState(null);
  const product = useResource(signal => api(`/products/${id}`, { signal }), [id]);
  const images = useResource(signal => api(`/product-images/product/${id}`, { signal }), [id]);
  const reviews = useResource(signal => api(`/reviews/product/${id}`, { signal }), [id]);
  useEffect(() => { setQuantity(1); setSelected(null); }, [id]);
  async function add() {
    if (!user) { navigate('/login', { state: { from: `/products/${id}` } }); return; }
    setBusy(true);
    try { await addToCart(Number(id), quantity); } catch (error) { toast(error.message, 'error'); } finally { setBusy(false); }
  }
  async function review(event) {
    event.preventDefault(); const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setReviewBusy(true); setReviewError(null);
    try {
      await api(`/reviews/product/${id}`, { method: 'POST', body: { rating: Number(values.rating), comment: values.comment } });
      form.reset(); reviews.reload(); toast('Thank you for sharing your thoughts.');
    } catch (error) { setReviewError(error); } finally { setReviewBusy(false); }
  }
  return <div className="container page"><Link className="back-link" to="/shop"><ArrowLeft size={15} /> Back to the collection</Link><Resource resource={product}>{p => <><div className="product-detail"><div><ProductImage className="detail-image" src={selected || p.primaryImageUrl || images.data?.[0]?.imageUrl} name={p.name} altText={p.imageAltText} />{images.error && <ErrorBox error={images.error} retry={images.reload} />}{images.data?.length > 1 && <div className="image-thumbnails">{images.data.map(image => <button aria-label={`View image ${image.id}`} aria-pressed={selected === image.imageUrl} key={image.id} onClick={() => setSelected(image.imageUrl)}><ProductImage src={image.imageUrl} name={p.name} /></button>)}</div>}</div><div className="detail-copy"><p className="eyebrow">{p.categoryName || 'THE EVERYDAY COLLECTION'}</p><h1>{p.name}</h1><p className="detail-price">{money(p.price)}</p>{reviews.data?.length > 0 && <a href="#reviews" className="review-summary"><Star size={16} fill="currentColor" /> {(reviews.data.reduce((sum, r) => sum + r.rating, 0) / reviews.data.length).toFixed(1)} <span>({reviews.data.length} reviews)</span></a>}<p className="product-description">{p.description || 'A little something for your everyday.'}</p><p className={`stock-note ${p.stockQuantity ? '' : 'out'}`}><i />{p.stockQuantity ? `${p.stockQuantity} available · Ready for your everyday` : 'Currently out of stock'}</p><div className="purchase-row"><div className="quantity-control"><button aria-label="Decrease quantity" disabled={quantity <= 1} onClick={() => setQuantity(quantity - 1)}><Minus size={15} /></button><input aria-label="Quantity" type="number" min="1" max={Math.max(p.stockQuantity, 1)} value={quantity} onChange={event => setQuantity(Math.min(Math.max(Number(event.target.value) || 1, 1), Math.max(p.stockQuantity, 1)))} /><button aria-label="Increase quantity" disabled={quantity >= p.stockQuantity} onClick={() => setQuantity(quantity + 1)}><Plus size={15} /></button></div><button className="button" disabled={busy || !p.stockQuantity} onClick={add}><ShoppingBag size={18} />{busy ? 'Adding…' : 'Add to bag'}</button></div><div className="product-promises"><span><Truck size={18} /> Pay with cash on delivery</span><span><Check size={18} /> Track your order from your account</span></div></div></div><section className="reviews-section" id="reviews"><div className="section-heading"><div><p className="eyebrow">FROM THE COMMUNITY</p><h2>A few kind words</h2></div></div><div className="two-columns"><div><Resource resource={reviews}>{data => data.length ? data.map(r => <article className="review" key={r.id}><div className="review-top"><strong>{r.userName}</strong><span className="stars" aria-label={`${r.rating} out of 5 stars`}>{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span></div><p>{r.comment || 'A happy everyday discovery.'}</p></article>) : <p className="muted">No reviews yet. Be the first to share your experience.</p>}</Resource></div><div className="card"><h3>Share a little feedback</h3><p className="muted small">You can review a product after it’s delivered. One review per product.</p>{user ? <form onSubmit={review}><Field label="Your rating" name="rating" required><select defaultValue="5">{[5,4,3,2,1].map(n => <option key={n} value={n}>{n} {n === 1 ? 'star' : 'stars'}</option>)}</select></Field><Field label="Your thoughts" name="comment" maxLength={1000}><textarea rows={4} placeholder="What did you love about it?" /></Field><ErrorBox error={reviewError} /><Submit busy={reviewBusy}>Post review <ArrowRight size={16} /></Submit></form> : <Link className="button secondary" to="/login" state={{ from: `/products/${id}` }}>Sign in to write a review</Link>}</div></div></section></>}</Resource></div>;
}
