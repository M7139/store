import React, { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, Leaf, Mail } from 'lucide-react';
import { api } from '../api';
import { ErrorBox, Field, Submit } from '../components';
import { useStore } from '../store';

const copy = {
  login: ['WELCOME BACK', 'A familiar little place.', 'Sign in to find your favorites and follow your orders.'],
  register: ['MAKE YOURSELF AT HOME', 'Good things start here.', 'Create an account and make the everyday yours.'],
  'forgot-password': ['A FRESH START', 'Let’s get you back in.', 'We’ll email you a link to reset your password.'],
  'reset-password': ['A FRESH START', 'Your new beginning.', 'Choose a new password with at least 8 characters.'],
  'verify-email': ['ONE LITTLE STEP', 'Make it official.', 'Verify your email to start shopping with us.'],
  'resend-verification': ['CHECK YOUR INBOX', 'Another little hello.', 'We’ll send you a new email verification link.'],
};

export default function Auth({ mode }) {
  const { user, login, logout, toast } = useStore();
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  useEffect(() => { setError(null); setSuccess(null); }, [mode]);
  const from = location.state?.from;
  const destination = typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/';
  if (user && (mode === 'login' || mode === 'register')) return <Navigate to={destination} replace />;
  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (values.confirmPassword !== undefined && values.confirmPassword !== (values.newPassword || values.password)) { setError('Those passwords don’t match. Please try again.'); return; }
    delete values.confirmPassword;
    setBusy(true); setError(null);
    try {
      const result = await api(mode === 'verify-email' ? `/auth/verify-email?${new URLSearchParams({ token: values.token })}` : `/auth/${mode}`, { method: mode === 'verify-email' ? 'GET' : 'POST', body: mode === 'verify-email' ? undefined : values, auth: false });
      if (mode === 'login') {
        login(result);
        navigate(destination, { replace: true });
        toast(`Welcome back, ${result.user.firstName}.`);
      } else {
        if (mode === 'reset-password') logout();
        setSuccess(mode === 'register' ? 'Your account is ready. Check your inbox to verify your email, then sign in.' : typeof result === 'string' ? result : 'All done. Please check your email for the next step.');
      }
    } catch (error) { setError(error); } finally { setBusy(false); }
  }
  const [eyebrow, title, description] = copy[mode];
  return <div className="container auth-layout"><aside className="auth-aside"><Leaf size={40} strokeWidth={1} /><h2>A little more<br /><em>everyday joy.</em></h2><p>Your favorites, your orders,<br />your own little corner of the store.</p><span className="auth-aside-mark">sedar.</span></aside><section className="auth-form"><Link className="back-link" to="/shop"><ArrowLeft size={14} /> Back to the store</Link><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="muted">{description}</p>{success ? <div className="success-panel" role="status"><CheckCircle2 size={32} /><h3>You’re all set.</h3><p>{success}</p><Link to="/login" className="button">Go to sign in <ArrowRight size={16} /></Link>{mode === 'register' && <Link to="/resend-verification" className="text-button">Need another verification email?</Link>}</div> : <form onSubmit={submit} key={mode}>
      {mode === 'register' && <div className="field-row"><Field label="First name" name="firstName" autoComplete="given-name" required maxLength={50} /><Field label="Last name" name="lastName" autoComplete="family-name" required maxLength={50} /></div>}
      {['login','register','forgot-password','resend-verification'].includes(mode) && <Field label="Email address" name="email" type="email" autoComplete="email" placeholder="you@example.com" required />}
      {['login','register'].includes(mode) && <Field label="Password" name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'register' ? 8 : undefined} required />}
      {['reset-password','verify-email'].includes(mode) && <Field label={mode === 'reset-password' ? 'Reset token from your email' : 'Verification token from your email'} name="token" defaultValue={params.get('token') || ''} required />}
      {mode === 'reset-password' && <Field label="New password" name="newPassword" type="password" minLength={8} autoComplete="new-password" required />}
      {['register','reset-password'].includes(mode) && <Field label="Confirm password" name="confirmPassword" type="password" minLength={8} autoComplete="new-password" required />}
      {mode === 'login' && <div className="auth-form-links"><Link to="/forgot-password">Forgot your password?</Link></div>}
      <ErrorBox error={error} /><Submit busy={busy}>{mode === 'login' ? 'Sign in' : mode === 'register' ? 'Create account' : mode === 'reset-password' ? 'Save new password' : mode === 'verify-email' ? 'Verify email' : 'Send email'} <ArrowRight size={16} /></Submit>
      {mode === 'login' ? <><p className="auth-switch">New around here? <Link to="/register">Create an account</Link></p><Link className="subtle-link" to="/resend-verification"><Mail size={14} /> Resend verification email</Link></> : <p className="auth-switch">Already have an account? <Link to="/login">Sign in</Link></p>}
    </form>}</section></div>;
}
