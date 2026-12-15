import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, ExternalLink, Leaf, RefreshCw, Sparkles, Unplug } from 'lucide-react';
import { api } from './api';
import { ErrorBox, Field, Modal, PageTitle, Resource, useResource } from './components';
import { useStore } from './store';

function PlanNotice() {
  return <div className="ai-plan-notice"><span><Sparkles size={14} /> Using ChatGPT plan · local demo</span><a href="https://chatgpt.com/settings/usage" target="_blank" rel="noopener noreferrer">Manage usage <ExternalLink size={12} /></a></div>;
}

export function AiSettings() {
  const resource = useResource(signal => api('/ai/admin/connection', { signal }), []);
  const [params, setParams] = useSearchParams();
  const [account, setAccount] = useState('auto');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [disconnecting, setDisconnecting] = useState(false);
  const [welcome, setWelcome] = useState(() => params.get('connection') === 'connected' && !localStorage.getItem('sedar-ai-plan-welcomed'));
  const { toast } = useStore();
  const result = params.get('connection');
  async function connect() {
    setBusy(true); setError(null);
    try {
      const selected = account === 'auto' ? resource.data?.registrations.find(registration => registration.selected)?.clientId : account;
      const response = await api('/ai/admin/connect', { method: 'POST', body: { clientId: selected || null } });
      const url = new URL(response.authorizationUrl);
      if (url.origin !== 'https://auth.openai.com') throw new Error('The sign-in link could not be verified.');
      window.location.assign(url.href);
    } catch (error) { setError(error); setBusy(false); }
  }
  async function disconnect() {
    setBusy(true); setError(null);
    try {
      const response = await api('/ai/admin/connection', { method: 'DELETE' });
      toast(response.remoteRevocationConfirmed ? 'ChatGPT disconnected.' : 'Disconnected locally. Remote revocation was not confirmed; remove the app in ChatGPT settings.', response.remoteRevocationConfirmed ? 'success' : 'error');
      setDisconnecting(false); resource.reload(); setParams({});
    } catch (error) { setError(error); } finally { setBusy(false); }
  }
  async function model(slug) {
    setBusy(true); setError(null);
    try { await api('/ai/admin/model', { method: 'PUT', body: { slug } }); resource.reload(); toast('AI model updated.'); }
    catch (error) { setError(error); } finally { setBusy(false); }
  }
  return <><PageTitle eyebrow="A LITTLE HELP, THOUGHTFULLY CONNECTED" title="Your AI studio." action={<button className="button secondary" onClick={resource.reload}><RefreshCw size={15} /> Refresh</button>}>Connect your ChatGPT plan for the local Sedar Soaps demonstration.</PageTitle>
    {result && result !== 'connected' && <ErrorBox error={result} />}
    <Resource resource={resource}>{status => <div className="ai-settings-grid"><section className="card ai-connection-card"><span className="ai-emblem"><Sparkles size={28} strokeWidth={1.2} /></span><h2>{status.connected ? 'A thoughtful connection.' : 'Bring your ChatGPT plan.'}</h2><p className="muted small">This local demo uses the account connected here for customer Soap Finder recommendations. Requests count toward that account’s ChatGPT plan limits.</p>
      {status.connected ? <><PlanNotice /><div className="ai-connected"><Check size={17} /><span>{status.email || 'Connected ChatGPT account'}</span></div><Field label="AI model" value={status.model || ''} disabled={busy || !status.models.length} onChange={event => model(event.target.value)}><select>{status.models.map(model => <option key={model.slug} value={model.slug}>{model.displayName}</option>)}</select></Field>{status.issue && <ErrorBox error={status.issue} />}<button className="button secondary" disabled={busy} onClick={() => setDisconnecting(true)}><Unplug size={15} /> Disconnect ChatGPT</button></> : <><p className="small muted">Sign in with your eligible ChatGPT account and allow this app to use your plan. No API key is needed for this connection.</p>{status.signedIn && !status.planEnabled && <ErrorBox error="The account is signed in, but ChatGPT plan usage was not granted. Reconnect and enable that permission." />}</>}
      {status.registrations.length>0 && <Field label="ChatGPT account to connect" value={account === 'auto' ? (status.registrations.find(registration => registration.selected)?.clientId || '') : account} onChange={event => setAccount(event.target.value)}><select><option value="">Use another ChatGPT account</option>{status.registrations.map((registration,index) => <option value={registration.clientId} key={registration.clientId}>{registration.label} · connection {index+1}</option>)}</select></Field>}
      {window.location.hostname !== '127.0.0.1' ? <a className="button" href="http://127.0.0.1:5173/admin/ai">Open the local connection page</a> : <button className="button chatgpt-connect" data-oai-siwc-button="" disabled={busy} onClick={connect}>{busy ? 'Opening ChatGPT…' : 'Continue with ChatGPT'} <ArrowRight size={16} /></button>}
      <ErrorBox error={error} /><p className="small muted spaced-top">Your store login stays separate. The connection’s credentials remain on this computer.</p>
    </section><section className="card ai-studio-notes"><Leaf size={28} strokeWidth={1.2} /><h2>A little help finding favorites.</h2><h3>For your customers</h3><p>Soap Finder suggests current products based on budget, scent preferences, and gifting plans.</p><Link className="text-button" to="/soap-finder">Try Soap Finder <ArrowRight size={15} /></Link><a href="https://chatgpt.com/settings/usage" className="text-button spaced-top" target="_blank" rel="noopener noreferrer">Manage ChatGPT usage <ExternalLink size={14} /></a></section></div>}</Resource>
    {welcome && resource.data?.connected && <Modal title="You’re using your ChatGPT plan" onClose={() => { localStorage.setItem('sedar-ai-plan-welcomed','1'); setWelcome(false); }}><p>Eligible AI requests in this local demo use your connected ChatGPT plan and its limits. You can manage the app’s access and allowance in ChatGPT usage settings.</p><button className="button" onClick={() => { localStorage.setItem('sedar-ai-plan-welcomed','1'); setWelcome(false); }}>Got it</button></Modal>}
    {disconnecting && <Modal title="Disconnect the demo’s ChatGPT account?" onClose={() => setDisconnecting(false)}><p>Soap Finder will pause until an account is connected again.</p><ErrorBox error={error} /><button className="button" disabled={busy} onClick={disconnect}>Disconnect ChatGPT</button></Modal>}
  </>;
}
