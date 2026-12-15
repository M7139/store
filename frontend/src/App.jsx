import React, { lazy, Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Bell, Check, ChevronDown, Leaf, Menu, Search, ShoppingBag, Truck, UserRound, X } from 'lucide-react';
import { useStore } from './store';
import { date, Empty, Loading, Protected } from './components';
import { Catalog, ProductDetail } from './pages/Shop';
import Auth from './pages/Auth';
const Cart = lazy(() => import('./pages/Cart'));
const Account = lazy(() => import('./pages/Account'));
const Orders = lazy(() => import('./pages/Orders'));
const Admin = lazy(() => import('./pages/Admin'));
const SoapFinder = lazy(() => import('./pages/SoapFinder'));

function Header() {
  const { user, cart, logout, notifications, clearNotifications, streamState } = useStore();
  const [mobile, setMobile] = useState(false);
  const [bell, setBell] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => { setMobile(false); setBell(false); }, [location.pathname]);
  const count = cart?.items?.reduce((sum, item) => sum + item.quantity, 0) || 0;
  return <>
    <div className="announcement"><span>A little good, delivered to your door.</span><span><Truck size={13} /> Cash on delivery available</span></div>
    <header className="site-header"><div className="header-inner">
      <Link to="/" className="wordmark" aria-label="Sedar Soaps home">sedar<span className="wordmark-dot">.</span><small>SOAPS</small></Link>
      <nav className="desktop-nav" aria-label="Main navigation"><NavLink to="/" end>Discover</NavLink><NavLink to="/shop">Shop all</NavLink><NavLink to="/soap-finder">Soap Finder</NavLink>{user && <NavLink to="/orders">My orders</NavLink>}{user?.role === 'ADMIN' && <NavLink to="/admin">Manage store <ArrowUpRight size={13} /></NavLink>}</nav>
      <div className="header-actions">
        <Link className="icon-button" to="/shop?focus=search" aria-label="Search products"><Search size={20} /></Link>
        {user && <div className="notification-wrap"><button className={`icon-button ${notifications.length ? 'has-dot' : ''}`} aria-label="Order notifications" aria-expanded={bell} onClick={() => setBell(!bell)}><Bell size={20} /></button>{bell && <><button className="popover-dismiss" aria-label="Close notifications" onClick={() => setBell(false)} /><section className="notification-panel" aria-label="Notifications"><div className="panel-heading"><h3>Order updates</h3><button className="icon-button" aria-label="Close notifications" onClick={() => setBell(false)}><X size={16} /></button></div><p className="stream-state"><i className={streamState === 'connected' ? 'online' : ''} />{streamState === 'connected' ? 'Live updates connected' : 'Connecting to live updates…'}</p>{notifications.length ? <><button className="text-button" onClick={clearNotifications}>Clear updates</button>{notifications.map(item => <Link to="/orders" key={item.id} className="notification-item"><Check size={18} /><span>{item.message}<small>{date(item.time)}</small></span></Link>)}</> : <p className="muted small">Your order updates will appear here during this visit.</p>}</section></>}</div>}
        <Link className="icon-button" to={user ? '/account' : '/login'} aria-label={user ? 'My account' : 'Sign in'}><UserRound size={20} /></Link>
        <Link className="bag-link" to="/cart" aria-label={`Shopping bag, ${count} items`}><ShoppingBag size={20} /><span className="bag-label">Bag</span><span className="bag-count">{count}</span></Link>
        <button className="icon-button mobile-toggle" aria-label="Toggle navigation" aria-expanded={mobile} onClick={() => setMobile(!mobile)}>{mobile ? <X size={21} /> : <Menu size={21} />}</button>
      </div>
    </div>{mobile && <nav className="mobile-nav" aria-label="Mobile navigation"><Link to="/">Discover</Link><Link to="/shop">Shop all</Link><Link to="/soap-finder">Soap Finder</Link>{user ? <><Link to="/orders">My orders</Link><Link to="/account">My account</Link>{user.role === 'ADMIN' && <Link to="/admin">Manage store</Link>}<button onClick={() => { logout(); navigate('/'); }}>Sign out</button></> : <Link to="/login">Sign in</Link>}</nav>}</header>
  </>;
}

function Footer() {
  return <footer className="site-footer"><div className="container footer-main"><div><Link to="/" className="wordmark">sedar<span>.</span><small>SOAPS</small></Link><p>Good things.<br />For your every day.</p></div><div><h3>Explore</h3><Link to="/shop">Shop the collection</Link><Link to="/orders">Track your orders</Link><Link to="/account">Your account</Link></div><div className="footer-note"><Leaf size={27} strokeWidth={1.2} /><h3>A more thoughtful everyday.</h3><p>Discover your next favorite.<br />Keep the things you love close.</p></div></div><div className="container footer-bottom"><span>© {new Date().getFullYear()} Sedar Soaps</span><span>Made for the little things.</span><span>Cash on delivery <ChevronDown size={12} /></span></div></footer>;
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, [pathname]);
  return null;
}

export default function App() {
  return <><a href="#main" className="skip-link">Skip to content</a><ScrollToTop /><Header /><main id="main" tabIndex={-1}><Suspense fallback={<Loading />}><Routes>
    <Route path="/" element={<Catalog home />} />
    <Route path="/shop" element={<Catalog />} /><Route path="/soap-finder" element={<Protected><SoapFinder /></Protected>} />
    <Route path="/products/:id" element={<ProductDetail />} />
    {['login', 'register', 'forgot-password', 'reset-password', 'verify-email', 'resend-verification'].map(path => <Route key={path} path={`/${path}`} element={<Auth mode={path} />} />)}
    <Route path="/cart" element={<Protected><Cart /></Protected>} />
    <Route path="/checkout" element={<Protected><Cart checkout /></Protected>} />
    <Route path="/account/*" element={<Protected><Account /></Protected>} />
    <Route path="/orders" element={<Protected><Orders /></Protected>} />
    <Route path="/orders/:id" element={<Protected><Orders /></Protected>} />
    <Route path="/admin/*" element={<Protected admin><Admin /></Protected>} />
    <Route path="*" element={<Empty title="This page wandered off." action={<Link className="button" to="/">Back to the store</Link>}>Let’s find you something good.</Empty>} />
  </Routes></Suspense></main><Footer /></>;
}
