'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import type { SearchRow } from '@/lib/search-data';

const NAMES = { google: 'Google', bing: 'Bing' } as const;
type Engine = keyof typeof NAMES;

interface Status {
  connected: { provider: string; siteUrl: string }[];
  googleReady: boolean;
}

/** The website typed before leaving for Google's sign-in page. */
const WEBSITE_KEY = 'aich.googleWebsite';

/** Brings the searches in from the person's own Google or Bing account, instead of a file. */
export function SearchConnect({
  orgId,
  engine,
  website,
  canWrite,
  onRows,
  onEngine,
}: {
  orgId: string;
  engine: Engine;
  website: string;
  canWrite: boolean;
  onRows: (engine: Engine, rows: SearchRow[]) => void;
  onEngine: (engine: Engine) => void;
}) {
  const { t } = useI18n();
  const [status, setStatus] = useState<Status | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [empty, setEmpty] = useState(false);
  const site = status?.connected.find((c) => c.provider === engine)?.siteUrl;
  const base = `/organizations/${orgId}/search-connections`;
  // The newest callback, so a slow answer is saved over the newest list.
  const save = useRef(onRows);
  save.current = onRows;

  const load = useCallback(() => apiFetch<Status>(base).then(setStatus), [base]);

  const run = useCallback(async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(false);
  }, []);

  const update = useCallback(
    () =>
      run(async () => {
        const got = await apiFetch<{ rows: SearchRow[] }>(`${base}/${engine}/searches`);
        setEmpty(got.rows.length === 0);
        if (got.rows.length) save.current(engine, got.rows);
      }),
    [base, engine, run],
  );

  // Coming back from Google's sign-in page, or just opening the page.
  useEffect(() => {
    if (!orgId) return;
    const back = new URLSearchParams(window.location.search);
    const code = back.get('code');
    const state = back.get('state');
    if (code || back.get('error')) window.history.replaceState(null, '', window.location.pathname);
    if (code && state) {
      onEngine('google');
      void run(async () => {
        await apiFetch(`${base}/google/finish`, {
          method: 'POST',
          body: JSON.stringify({
            code,
            state,
            website: sessionStorage.getItem(WEBSITE_KEY) || undefined,
          }),
        });
        await load();
      });
    } else {
      load().catch(() => {
        /* adding a file still works */
      });
    }
  }, [orgId, base, load, run]);

  // A connected engine is read again each time it is shown.
  useEffect(() => {
    if (site) void update();
  }, [site, update]);

  if (!status || (!site && !canWrite) || (!site && engine === 'google' && !status.googleReady)) {
    return error ? (
      <p role="alert" className="text-sm text-red-600">
        {error}
      </p>
    ) : null;
  }

  const connectBing = () =>
    run(async () => {
      await apiFetch(`${base}/bing`, {
        method: 'POST',
        body: JSON.stringify({ apiKey, website: website.trim() || undefined }),
      });
      setApiKey('');
      await load();
    });

  const connectGoogle = () =>
    run(async () => {
      const { url } = await apiFetch<{ url: string }>(`${base}/google/start`, { method: 'POST' });
      sessionStorage.setItem(WEBSITE_KEY, website.trim());
      window.location.assign(url);
    });

  const disconnect = () =>
    run(async () => {
      await apiFetch(`${base}/${engine}`, { method: 'DELETE' });
      await load();
    });

  return (
    <div className="rounded-xl border border-line p-4">
      {site ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <p className="min-w-0 flex-1">
            <span className="font-semibold text-green-700">
              {t('con.on', { name: NAMES[engine] })}
            </span>{' '}
            <span className="break-all text-muted" dir="ltr">
              {site.replace('sc-domain:', '')}
            </span>
          </p>
          <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={update}>
            {busy ? t('con.reading') : t('con.update')}
          </button>
          {canWrite && (
            <button type="button" className="text-xs text-muted underline" onClick={disconnect}>
              {t('con.off')}
            </button>
          )}
        </div>
      ) : engine === 'google' ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">{t('con.auto', { name: 'Google' })}</p>
          <button
            type="button"
            className="btn-primary btn-sm"
            disabled={busy}
            onClick={connectGoogle}
          >
            {t('con.connect', { name: 'Google' })}
          </button>
        </div>
      ) : (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void connectBing();
          }}
        >
          <p className="text-sm text-muted">{t('con.auto', { name: 'Bing' })}</p>
          <p className="text-xs text-muted">{t('con.bingHow')}</p>
          <div className="flex flex-wrap gap-2">
            <input
              type="password"
              autoComplete="off"
              className="input min-w-0 flex-1"
              placeholder={t('con.key')}
              aria-label={t('con.key')}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />
            <button type="submit" className="btn-primary btn-sm" disabled={busy || !apiKey.trim()}>
              {busy ? t('con.reading') : t('con.connect', { name: 'Bing' })}
            </button>
          </div>
        </form>
      )}
      {empty && <p className="mt-2 text-sm text-muted">{t('con.empty')}</p>}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
