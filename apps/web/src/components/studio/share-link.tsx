'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';

/** Creates, copies and switches off the public link of an article. */
export function ShareLink({
  orgId,
  contentId,
  initial,
}: {
  orgId: string;
  contentId: string;
  initial: string | null;
}) {
  const { t } = useI18n();
  const [token, setToken] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const url =
    token && typeof window !== 'undefined' ? window.location.origin + '/shared/' + token : '';

  async function set(method: 'POST' | 'DELETE') {
    setBusy(true);
    setError('');
    setCopied(false);
    try {
      const r = await apiFetch<{ shareToken: string | null }>(
        `/organizations/${orgId}/content/${contentId}/share`,
        { method },
      );
      setToken(r.shareToken);
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(false);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setError(t('artlink.copyFailed'));
    }
  }

  return (
    <section className="card space-y-2 p-4 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{t('artlink.title')}</h2>
          <p className="text-xs text-muted">{token ? t('artlink.on') : t('artlink.off')}</p>
        </div>
        {!token && (
          <button type="button" className="btn-primary" disabled={busy} onClick={() => set('POST')}>
            {t('artlink.create')}
          </button>
        )}
      </div>
      {token && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="input min-w-0 flex-1"
            readOnly
            dir="ltr"
            aria-label={t('artlink.title')}
            value={url}
            onFocus={(e) => e.target.select()}
          />
          <button type="button" className="btn-primary" onClick={copy}>
            {copied ? t('artlink.copied') : t('artlink.copy')}
          </button>
          <button type="button" className="btn-ghost" disabled={busy} onClick={() => set('DELETE')}>
            {t('artlink.stop')}
          </button>
        </div>
      )}
      {error && <p className="text-xs text-red-700">{error}</p>}
    </section>
  );
}
