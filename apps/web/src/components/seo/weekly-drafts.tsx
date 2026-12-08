'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { apiFetch, Lang } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { SeoPlan, weeklyItems } from '@/lib/seo-plan';

interface Saved {
  enabled: boolean;
  nextRunAt: string;
  lastError: string | null;
  items: { title: string; status: 'pending' | 'done' | 'failed'; contentId?: string }[];
}

/** One draft a week from the strategies. Nothing is ever published without a person's approval. */
export function WeeklyDrafts({
  orgId,
  plan,
  language,
  documents,
  documentId,
  canWrite,
}: {
  orgId: string;
  plan: SeoPlan | null;
  language: Lang;
  documents: { id: string; title: string }[];
  documentId: string;
  canWrite: boolean;
}) {
  const { t, dateLocale } = useI18n();
  const url = `/organizations/${orgId}/article-plan`;
  const [saved, setSaved] = useState<Saved | null>(null);
  const [chosen, setChosen] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sourceId = chosen || documentId;

  const load = useCallback(() => {
    apiFetch<{ plan: Saved | null }>(url)
      .then((r) => setSaved(r.plan))
      .catch(() => setSaved(null));
  }, [url]);
  useEffect(load, [load]);

  async function send(method: 'PUT' | 'PATCH' | 'DELETE', body?: object) {
    setBusy(true);
    setError('');
    try {
      await apiFetch(url, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
      load();
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(false);
  }

  const items = plan ? weeklyItems(plan) : [];
  if (!saved && (!items.length || !canWrite)) return null;

  return (
    <section className="card space-y-3 p-6">
      <h2 className="font-display text-lg font-semibold">{t('weekly.title')}</h2>
      <p className="text-xs text-muted">{t('weekly.hint')}</p>

      {saved && (
        <>
          <p className="text-sm font-semibold">
            {saved.enabled
              ? t('weekly.next', { date: new Date(saved.nextRunAt).toLocaleDateString(dateLocale) })
              : t('weekly.stopped')}
          </p>
          {saved.lastError && (
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              {describeError(new Error(saved.lastError))}
            </p>
          )}
          <ol className="list-decimal space-y-1 ps-5 text-sm">
            {saved.items.map((i, n) => (
              <li key={n}>
                <span dir="auto">{i.title}</span>{' '}
                {i.contentId ? (
                  <Link href={`/studio/${i.contentId}`} className="text-xs text-brand underline">
                    {t('weekly.open')}
                  </Link>
                ) : (
                  i.status === 'failed' && (
                    <span className="text-xs text-amber-800">{t('weekly.failed')}</span>
                  )
                )}
              </li>
            ))}
          </ol>
          {canWrite && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-ghost btn-sm"
                disabled={busy}
                onClick={() => send('PATCH', { enabled: !saved.enabled })}
              >
                {t(saved.enabled ? 'weekly.pause' : 'weekly.resume')}
              </button>
              <button
                type="button"
                className="btn-ghost btn-sm"
                disabled={busy}
                onClick={() => send('DELETE')}
              >
                {t('weekly.remove')}
              </button>
              <button type="button" className="btn-ghost btn-sm" onClick={load}>
                {t('weekly.refresh')}
              </button>
            </div>
          )}
        </>
      )}

      {canWrite && items.length > 0 && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="block text-sm">
            <span className="font-semibold">{t('weekly.document')}</span>
            <select
              className="input mt-1"
              value={sourceId}
              onChange={(e) => setChosen(e.target.value)}
            >
              <option value="">{t('play.noDocument')}</option>
              {documents.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn-primary"
            disabled={busy || !sourceId}
            onClick={() => send('PUT', { sourceId, language, items })}
          >
            {t(saved ? 'weekly.replace' : 'weekly.start', { n: items.length })}
          </button>
        </div>
      )}
      {error && <p className="text-sm text-danger-ink">{error}</p>}
    </section>
  );
}
