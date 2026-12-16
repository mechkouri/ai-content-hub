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
  bingReady: boolean;
}

/** Which engine, and which website, before leaving for the sign-in page. */
const LEAVING_KEY = 'aich.connecting';

function readLeaving(): { engine: Engine; website?: string } {
  try {
    const saved = JSON.parse(sessionStorage.getItem(LEAVING_KEY) ?? 'null');
    if (saved?.engine === 'bing') return saved;
    return { engine: 'google', website: saved?.website };
  } catch {
    return { engine: 'google' };
  }
}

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

  // Coming back from the sign-in page, or just opening the page.
  useEffect(() => {
    if (!orgId) return;
    const back = new URLSearchParams(window.location.search);
    const code = back.get('code');
    const state = back.get('state');
    if (code || back.get('error')) window.history.replaceState(null, '', window.location.pathname);
    if (code && state) {
      const left = readLeaving();
      onEngine(left.engine);
      void run(async () => {
        await apiFetch(`${base}/${left.engine}/finish`, {
          method: 'POST',
          body: JSON.stringify({ code, state, website: left.website || undefined }),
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

  const ready = engine === 'google' ? status?.googleReady : status?.bingReady;
  // Without the one-button sign-in, Bing can still be connected with a key; Google cannot.
  if (!status || (!site && (!canWrite || (engine === 'google' && !ready)))) {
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

  const signIn = () =>
    run(async () => {
      const { url } = await apiFetch<{ url: string }>(`${base}/${engine}/start`, {
        method: 'POST',
      });
      sessionStorage.setItem(LEAVING_KEY, JSON.stringify({ engine, website: website.trim() }));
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
      ) : ready ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">{t('con.auto', { name: NAMES[engine] })}</p>
          <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={signIn}>
            {busy ? t('con.reading') : t('con.connect', { name: NAMES[engine] })}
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
              className="input min-w-full flex-1 sm:min-w-0"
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
