'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiFetch, ContentSummary, PublishJob } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import {
  boostList,
  PageLine,
  rankRows,
  RankRow,
  ranksToCsv,
  rankSummary,
} from '@/lib/rank-tracking';

interface Pages {
  siteUrl: string;
  now: PageLine[];
  before: PageLine[];
}

const GROUPS = ['top3', 'page1', 'page2', 'far', 'none'] as const;
const TONE: Record<(typeof GROUPS)[number], string> = {
  top3: 'bg-emerald-100 text-emerald-800',
  page1: 'bg-sky-100 text-sky-800',
  page2: 'bg-amber-100 text-amber-800',
  far: 'bg-slate-100 text-slate-700',
  none: 'bg-slate-100 text-slate-500',
};

/** Where each published article ranks on Google, with the move since the 28 days before. */
export function RankTracking({ orgId, articles }: { orgId: string; articles: ContentSummary[] }) {
  const { t } = useI18n();
  const [state, setState] = useState<'loading' | 'not-connected' | 'error' | 'ready'>('loading');
  const [message, setMessage] = useState('');
  const [rows, setRows] = useState<RankRow[]>([]);

  useEffect(() => {
    if (!orgId) return;
    let stale = false;
    const base = `/organizations/${orgId}`;
    (async () => {
      setState('loading');
      const status = await apiFetch<{ connected: { provider: string }[] }>(
        `${base}/search-connections`,
      );
      if (!status.connected.some((c) => c.provider === 'google')) {
        if (!stale) setState('not-connected');
        return;
      }
      const [pages, jobs] = await Promise.all([
        apiFetch<Pages>(`${base}/search-connections/google/pages`),
        apiFetch<PublishJob[]>(`${base}/publishing/jobs`),
      ]);
      if (stale) return;
      setRows(rankRows(jobs, articles, pages.now, pages.before));
      setState('ready');
    })().catch((e) => {
      if (stale) return;
      setMessage(describeError(e));
      setState('error');
    });
    return () => {
      stale = true;
    };
  }, [orgId, articles]);

  if (state === 'loading') return <p className="text-sm text-muted">{t('rank.loading')}</p>;
  if (state === 'not-connected') {
    return <p className="card p-5 text-sm text-muted">{t('rank.connect')}</p>;
  }
  if (state === 'error') {
    return (
      <p role="alert" className="text-sm text-red-600">
        {message}
      </p>
    );
  }
  if (!rows.length) return <p className="card p-5 text-sm text-muted">{t('rank.empty')}</p>;

  const summary = rankSummary(rows);
  const boost = boostList(rows);
  function download() {
    const csv = ranksToCsv(rows, [
      t('rank.csv.article'),
      t('rank.csv.address'),
      t('rank.csv.place'),
      t('rank.csv.move'),
      t('rank.csv.clicks'),
      t('rank.csv.views'),
    ]);
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'google-rank.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">{t('rank.intro')}</p>
        <button type="button" className="btn-ghost btn-sm" onClick={download}>
          {t('rank.download')}
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {GROUPS.map((g) => (
          <span key={g} className={`rounded-full px-3 py-1 text-xs font-semibold ${TONE[g]}`}>
            {t(`rank.group.${g}`)}: {summary[g]}
          </span>
        ))}
      </div>
      {boost.length > 0 && (
        <div className="card space-y-2 p-4">
          <h3 className="font-display text-base font-semibold">{t('rank.boost')}</h3>
          <p className="text-xs text-muted">{t('rank.boostHint')}</p>
          <ul className="divide-y divide-line">
            {boost.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <span className="min-w-0 flex-1" dir="auto">
                  {r.title}
                  <span className="block text-xs text-muted">
                    {r.reason === 'dropped'
                      ? t('rank.boostDropped', { n: Math.abs(r.move!), place: r.position! })
                      : t('rank.boostAlmost', { place: r.position! })}
                  </span>
                </span>
                <Link href={`/studio/${r.id}`} className="btn-ghost btn-sm">
                  {t('rank.improve')}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ul className="card divide-y divide-line">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
            <div className="min-w-0 flex-1">
              <a
                href={r.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold hover:underline"
                dir="auto"
              >
                {r.title}
              </a>
              <p className="text-xs text-muted">
                {r.position == null
                  ? t('rank.waiting')
                  : t('rank.stats', { clicks: r.clicks, views: r.impressions })}
              </p>
            </div>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${TONE[r.group]}`}>
              {r.position == null ? t('rank.group.none') : `#${r.position}`}
            </span>
            <span
              className={`w-24 text-end text-xs font-semibold ${
                r.move == null || r.move === 0
                  ? 'text-muted'
                  : r.move > 0
                    ? 'text-emerald-700'
                    : 'text-red-600'
              }`}
            >
              {r.move == null
                ? r.position == null
                  ? ''
                  : t('rank.new')
                : r.move === 0
                  ? t('rank.same')
                  : r.move > 0
                    ? t('rank.up', { n: r.move })
                    : t('rank.down', { n: Math.abs(r.move) })}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
