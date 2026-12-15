import React, { useEffect, useId, useRef, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { AlertCircle, ArrowRight, Check, LoaderCircle, Package, X } from 'lucide-react';
import { imageUrl } from './api';
import { useStore } from './store';

const currency = import.meta.env.VITE_CURRENCY || 'BHD';
export const money = (value) => new Intl.NumberFormat('en-BH', { style: 'currency', currency }).format(Number(value || 0));
export const date = (value) => value ? new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
export const titleCase = (value = '') => value.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

export function Field({ label, children, ...props }) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{label}</label>{children ? React.cloneElement(children, { id, ...props }) : <input id={id} {...props} />}</div>;
}
export function Submit({ busy, children, ...props }) {
  return <button type="submit" className="button" disabled={busy} {...props}>{busy ? <LoaderCircle size={17} className="spin" /> : null}{children}</button>;
}
export function ErrorBox({ error, retry }) {
  if (!error) return null;
  return <div className="error-box" role="alert"><AlertCircle size={20} /><div>{error.message || error}{retry && <button className="text-button" onClick={retry}>Try again <ArrowRight size={14} /></button>}</div></div>;
}
export function Loading() { return <div className="loading" role="status"><LoaderCircle className="spin" size={24} /> A little moment…</div>; }
export function Empty({ icon: Icon = Package, title, children, action }) {
  return <div className="empty"><span className="empty-icon"><Icon size={30} strokeWidth={1.3} /></span><h2>{title}</h2><p>{children}</p>{action}</div>;
}
export function PageTitle({ eyebrow, title, children, action }) {
  return <div className="page-title"><div><p className="eyebrow">{eyebrow || 'SEDAR SOAPS'}</p><h1>{title}</h1>{children && <p className="muted">{children}</p>}</div>{action}</div>;
}
export function Status({ value }) { return <span className={`status status-${value?.toLowerCase()}`}>{value === 'DELIVERED' || value === 'PAID' || value === 'ACTIVE' ? <Check size={12} /> : null}{titleCase(value)}</span>; }
export function ProductImage({ src, name, altText, className = '' }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return <div className={`product-image ${className}`}>{src && !failed ? <img src={imageUrl(src)} alt={altText || name} loading="lazy" onError={() => setFailed(true)} /> : <div className="image-placeholder"><Package size={45} strokeWidth={0.8} /><span>{name || 'Sedar Soaps'}</span></div>}</div>;
}
export function Protected({ admin = false, children }) {
  const { user } = useStore();
  const location = useLocation();
  if (!user) return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  if (admin && user.role !== 'ADMIN') return <Empty title="This area is for store administrators." action={<Link className="button" to="/">Back to the store</Link>} />;
  return children;
}

export function Modal({ title, children, onClose }) {
  const dialog = useRef(null);
  const heading = useId();
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog ref={dialog} className="modal" aria-labelledby={heading} onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === dialog.current) onClose(); }}><div className="modal-heading"><h2 id={heading}>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={20} /></button></div>{children}</dialog>;
}

export function useResource(loader, dependencies = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(null);
    Promise.resolve().then(() => loader(controller.signal)).then(result => {
      if (!controller.signal.aborted) setData(result);
    }).catch(error => {
      if (!controller.signal.aborted) setError(error);
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
    // Callers explicitly supply the values that invalidate this resource.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...dependencies, version]);
  return { data, error, loading, reload: () => setVersion(current => current + 1), setData };
}

export function Resource({ resource, children }) {
  if (resource.loading) return <Loading />;
  if (resource.error) return <ErrorBox error={resource.error} retry={resource.reload} />;
  return children(resource.data);
}
