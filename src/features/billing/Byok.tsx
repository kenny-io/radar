'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError } from '@/client/api';
import { Btn, Field, Status } from '@/components/ui';
import type { ByokStatus } from '@/lib/types';

const endpoint = '/api/billing/byok';
type Result = { ok: true; byok: ByokStatus; next: string };

export function ByokForm({ status, onSaved, onCancel, onBusy }: {
  status: ByokStatus;
  onSaved?: (next: ByokStatus) => void;
  onCancel?: () => void;
  onBusy?: (busy: boolean) => void;
}) {
  const [mounted, setMounted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [removeVoice, setRemoveVoice] = useState(false);
  const router = useRef<HTMLInputElement>(null);
  const voice = useRef<HTMLInputElement>(null);
  const editing = status.connected;
  useEffect(() => { setMounted(true); }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!mounted || busy) return;
    const openrouter = router.current?.value.trim();
    const elevenlabs = voice.current?.value.trim();
    if (!editing && !openrouter) {
      setError('Enter an OpenRouter API key to start for free.');
      router.current?.focus();
      return;
    }
    if (!openrouter && !elevenlabs && !removeVoice) {
      setError('Enter a replacement key or choose Cancel to keep your existing keys.');
      return;
    }
    setBusy(true); onBusy?.(true); setError('');
    try {
      const result = await api<Result>(endpoint, { body: {
        ...(openrouter && { openrouter }),
        ...(removeVoice ? { elevenlabs: null } : elevenlabs && { elevenlabs }),
      } });
      if (router.current) router.current.value = '';
      if (voice.current) voice.current.value = '';
      if (onSaved) onSaved(result.byok);
      else window.location.assign(result.next);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Couldn’t reach Radar. Check your connection and try again.');
      setBusy(false); onBusy?.(false);
    }
  }

  // Uncontrolled, unnamed fields keep credentials out of React state and native form submissions.
  return <form className="col" style={{ gap: 16, minWidth: 0 }} onSubmit={save} autoComplete="off" aria-busy={busy} noValidate>
    <p className="small sub">{editing ? 'Leave a field blank to keep its current key.' : 'Your key covers all businesses you own. Team activity and scheduled work can incur charges even when you’re offline. Set a spending limit with your provider.'}</p>
    <Field label="OpenRouter API key" hint={<><a href="https://openrouter.ai/settings/keys" target="_blank" rel="noopener noreferrer">Create a key</a> with credits for text, search, images and AI visibility.</>}>
      <input ref={router} className="input" type="password" aria-label="OpenRouter API key" placeholder={editing ? 'Keep current key' : 'sk-or-v1-…'} disabled={!mounted || busy} required={!editing} autoComplete="new-password" autoCapitalize="none" spellCheck={false} maxLength={512} />
    </Field>
    <Field label="ElevenLabs API key" mark={<span className="xs sub">Optional</span>}
      hint={<>Only for narrated videos. <a href="https://elevenlabs.io/app/developers/api-keys" target="_blank" rel="noopener noreferrer">Create a key</a> with Text to Speech and User read access.</>}>
      <input ref={voice} className="input" type="password" aria-label="ElevenLabs API key" placeholder={status.elevenlabs ? 'Keep current key' : 'sk_…'} disabled={!mounted || busy || removeVoice} autoComplete="new-password" autoCapitalize="none" spellCheck={false} maxLength={512} />
    </Field>
    {status.elevenlabs && <label className="row small" style={{ gap: 8 }}><input type="checkbox" disabled={busy} checked={removeVoice} onChange={e => setRemoveVoice(e.target.checked)} />Remove the ElevenLabs key</label>}
    <p className="xs sub">Radar encrypts your keys and never shows them to teammates. If a key fails, Radar won’t switch to its own AI.</p>
    {error && <p className="small" role="alert" style={{ color: 'var(--bad)' }}>{error}</p>}
    <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
      <Btn type="submit" kind="primary" size={editing ? 'sm' : 'lg'} className={editing ? '' : 'btn-block'} disabled={!mounted} loading={busy}>
        {busy ? 'Checking keys…' : editing ? 'Save changes' : 'Connect and start free'}
      </Btn>
      {onCancel && <Btn size="sm" onClick={onCancel} disabled={busy}>Cancel</Btn>}
    </div>
  </form>;
}

export function ByokManagement({ status, onSaved }: { status: ByokStatus; onSaved: (status: ByokStatus) => void }) {
  const [mode, setMode] = useState<'view' | 'edit' | 'remove'>('view');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function disconnect() {
    setBusy(true); setError('');
    try {
      const result = await api<Result>(endpoint, { method: 'DELETE', body: {} });
      window.location.assign(result.next);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Couldn’t disconnect. Try again.');
      setBusy(false);
    }
  }
  if (mode === 'edit') return <ByokForm status={status} onCancel={() => setMode('view')} onSaved={next => {
    onSaved(next); setMessage('AI keys updated.'); setMode('view');
  }} />;
  if (mode === 'remove') return <div className="col" style={{ gap: 12 }}>
    <strong className="small">Disconnect your AI keys?</strong>
    <p className="small sub">Removing your keys pauses access and AI automation for every business you own. Social posts you already scheduled can still go out. Requests in progress may finish. Your work stays saved. Reconnect or choose Radar’s paid plan to resume.</p>
    {error && <p className="small" role="alert" style={{ color: 'var(--bad)' }}>{error}</p>}
    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
      <Btn size="sm" kind="danger" loading={busy} onClick={disconnect}>Disconnect and pause</Btn>
      <Btn size="sm" disabled={busy} onClick={() => setMode('view')}>Cancel</Btn>
    </div>
  </div>;
  return <>
    <Status tone="ok">OpenRouter connected</Status>
    {status.elevenlabs ? <Status tone="ok">ElevenLabs connected</Status> : <p className="xs sub">Add an ElevenLabs key for narrated videos.</p>}
    <p className="small sub">Your providers bill you for AI usage across your businesses, including team activity and automation.</p>
    <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
      <Btn size="sm" onClick={() => { setMode('edit'); setMessage(''); }}>Manage keys</Btn>
      <Btn size="sm" kind="link" onClick={() => { setMode('remove'); setError(''); setMessage(''); }}>Disconnect keys</Btn>
    </div>
    {message && <p className="small" role="status">{message}</p>}
    <p className="xs sub">To switch to Radar’s $50/month plan with AI included, disconnect your keys first.</p>
  </>;
}
