import React, { useRef, useState } from 'react';
import { Link, NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import { ArrowRight, Camera, KeyRound, LogOut, MapPin, MessageSquare, Package, UserRound } from 'lucide-react';
import { api, imageUrl } from '../api';
import { date, Empty, ErrorBox, Field, Modal, PageTitle, Resource, Submit, useResource } from '../components';
import { useStore } from '../store';
import { AddressForm, AddressText } from './Cart';

function Profile() {
  const { user, updateUser, toast } = useStore();
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState(null);
  const fileInput = useRef(null);
  async function save(event) {
    event.preventDefault(); const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setError(null);
    try { updateUser(await api('/users/me', { method: 'PUT', body: values })); toast('Your profile is updated.'); } catch (error) { setError(error); } finally { setBusy(false); }
  }
  async function upload(event) {
    const file = event.target.files?.[0]; if (!file) return;
    setUploading(true); setError(null);
    try { const body = new FormData(); body.append('file', file); updateUser(await api('/users/me/profile-picture', { method: 'POST', body })); toast('Your new picture is ready.'); } catch (error) { setError(error); } finally { setUploading(false); event.target.value = ''; }
  }
  return <section className="card"><h2>The little details</h2><div className="profile-picture-row"><div className="avatar">{user.profilePictureUrl ? <img src={imageUrl(user.profilePictureUrl)} alt={`${user.firstName}'s profile`} /> : <span>{user.firstName?.[0]}{user.lastName?.[0]}</span>}</div><div><button className="button secondary" disabled={uploading} onClick={() => fileInput.current.click()}><Camera size={16} />{uploading ? 'Uploading…' : 'Change photo'}</button><input className="sr-only" aria-label="Profile picture" ref={fileInput} type="file" accept="image/jpeg,image/png" onChange={upload} /><p className="small muted">JPG or PNG · up to 5 MB</p></div></div><form onSubmit={save} key={user.id}><div className="field-row"><Field label="First name" name="firstName" defaultValue={user.firstName} maxLength={50} autoComplete="given-name" required /><Field label="Last name" name="lastName" defaultValue={user.lastName} maxLength={50} autoComplete="family-name" required /></div><Field label="Email address" type="email" value={user.email} disabled /><p className="small muted">{user.verified ? 'Your email address is verified.' : 'Please verify your email address.'}</p><ErrorBox error={error} /><Submit busy={busy}>Save changes <ArrowRight size={16} /></Submit></form></section>;
}

function Address() {
  const { toast } = useStore();
  const resource = useResource(async signal => { try { return await api('/addresses/me', { signal }); } catch (error) { if (error.status === 404) return null; throw error; } }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [deleting, setDeleting] = useState(false);
  async function save(values) {
    setBusy(true); setError(null);
    try { resource.setData(await api('/addresses/me', { method: resource.data ? 'PUT' : 'POST', body: values })); toast('Delivery address saved.'); } catch (error) { setError(error); } finally { setBusy(false); }
  }
  async function remove() {
    setBusy(true); setError(null);
    try { await api('/addresses/me', { method: 'DELETE' }); resource.setData(null); setDeleting(false); toast('Address removed.'); } catch (error) { setError(error); } finally { setBusy(false); }
  }
  return <section className="card"><h2>Your delivery address</h2><p className="muted">Where your everyday favorites find you.</p><Resource resource={resource}>{value => <><AddressForm key={value?.id || 'new'} initial={value || {}} onSave={save} busy={busy} error={error} />{value && <button className="text-button danger-text spaced-top" onClick={() => setDeleting(true)}>Delete address</button>}</>}</Resource>{deleting && <Modal title="Delete your delivery address?" onClose={() => setDeleting(false)}><p>You’ll need to add an address again before your next checkout.</p><ErrorBox error={error} /><div className="button-row"><button className="button danger" disabled={busy} onClick={remove}>Delete address</button><button className="button secondary" onClick={() => setDeleting(false)}>Keep address</button></div></Modal>}</section>;
}

function Password() {
  const { logout, toast } = useStore();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  async function save(event) {
    event.preventDefault(); const values = Object.fromEntries(new FormData(event.currentTarget));
    if (values.newPassword !== values.confirmPassword) { setError('Your new passwords don’t match.'); return; }
    delete values.confirmPassword; setBusy(true); setError(null);
    try { await api('/users/me/password', { method: 'PATCH', body: values }); logout(); toast('Password changed. Please sign in with your new password.'); navigate('/login'); } catch (error) { setError(error); } finally { setBusy(false); }
  }
  return <section className="card"><h2>A fresh password</h2><p className="muted">Updating your password signs you out of existing sessions.</p><form onSubmit={save}><Field label="Current password" name="currentPassword" type="password" autoComplete="current-password" required /><Field label="New password" name="newPassword" type="password" minLength={8} autoComplete="new-password" required /><Field label="Confirm new password" name="confirmPassword" type="password" minLength={8} autoComplete="new-password" required /><ErrorBox error={error} /><Submit busy={busy}>Change password <KeyRound size={16} /></Submit></form></section>;
}

function Reviews() {
  const { toast } = useStore();
  const resource = useResource(signal => api('/reviews/me', { signal }), []);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  async function save(event) {
    event.preventDefault(); const values = Object.fromEntries(new FormData(event.currentTarget)); setBusy(true); setError(null);
    try { await api(`/reviews/${editing.id}`, { method: 'PUT', body: { rating: Number(values.rating), comment: values.comment } }); setEditing(null); resource.reload(); toast('Review updated.'); } catch (error) { setError(error); } finally { setBusy(false); }
  }
  async function remove() {
    setBusy(true); setError(null);
    try { await api(`/reviews/${deleting.id}`, { method: 'DELETE' }); setDeleting(null); resource.reload(); toast('Review removed.'); } catch (error) { setError(error); } finally { setBusy(false); }
  }
  return <section className="card"><h2>Your kind words</h2><Resource resource={resource}>{data => data.length ? data.map(review => <article className="review" key={review.id}><div className="review-top"><Link to={`/products/${review.productId}`} className="text-button">View product <ArrowRight size={14} /></Link><span className="stars" aria-label={`${review.rating} stars`}>{'★'.repeat(review.rating)}</span></div><p>{review.comment}</p><p className="small muted">{date(review.updatedAt || review.createdAt)}</p><div className="button-row"><button className="text-button" onClick={() => { setError(null); setEditing(review); }}>Edit review</button><button className="text-button danger-text" onClick={() => { setError(null); setDeleting(review); }}>Delete</button></div></article>) : <Empty icon={MessageSquare} title="Your story is still being written.">After a delivery, visit a product to leave a review.</Empty>}</Resource>{editing && <Modal title="Edit your review" onClose={() => setEditing(null)}><form onSubmit={save}><Field label="Rating" name="rating"><select defaultValue={editing.rating}>{[5,4,3,2,1].map(n => <option key={n} value={n}>{n} stars</option>)}</select></Field><Field label="Your thoughts" name="comment" maxLength={1000}><textarea rows={4} defaultValue={editing.comment} /></Field><ErrorBox error={error} /><Submit busy={busy}>Save review</Submit></form></Modal>}{deleting && <Modal title="Delete this review?" onClose={() => setDeleting(null)}><p>This removes your rating and comment.</p><ErrorBox error={error} /><button className="button danger" disabled={busy} onClick={remove}>Delete review</button></Modal>}</section>;
}

export default function Account() {
  const { user, logout } = useStore();
  const navigate = useNavigate();
  return <div className="container page"><PageTitle eyebrow="YOUR LITTLE CORNER" title={`Hello, ${user.firstName}.`}>Make yourself at home.</PageTitle><div className="account-layout"><aside className="account-nav"><NavLink to="/account" end><UserRound size={18} /> My profile</NavLink><NavLink to="/account/address"><MapPin size={18} /> Delivery address</NavLink><Link to="/orders"><Package size={18} /> My orders</Link><NavLink to="/account/reviews"><MessageSquare size={18} /> My reviews</NavLink><NavLink to="/account/password"><KeyRound size={18} /> Change password</NavLink><button onClick={() => { logout(); navigate('/'); }}><LogOut size={18} /> Sign out</button></aside><Routes><Route index element={<Profile />} /><Route path="address" element={<Address />} /><Route path="password" element={<Password />} /><Route path="reviews" element={<Reviews />} /><Route path="*" element={<Empty title="Account page not found" action={<Link className="button" to="/account">My profile</Link>} />} /></Routes></div></div>;
}
