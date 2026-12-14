'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { ContentSummary } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { readSearches, searchAdvice, SearchRow } from '@/lib/search-data';
import { writeArticleLink, writtenArticle } from '@/lib/seo-plan';

const MAX_FILE = 5 * 1024 * 1024;
const MAX_KEPT = 500;

const ENGINES = { google: 'Google', bing: 'Bing' } as const;
type Engine = keyof typeof ENGINES;

/** The person's real searches, from their Google or Bing export, and what to do about them. */
export function SearchData({
  storageKey,
  articles,
  language,
  canWrite,
}: {
  storageKey: string;
  articles: ContentSummary[];
  language: string;
  canWrite: boolean;
}) {
  const { t } = useI18n();
  const [engine, setEngine] = useState<Engine>('google');
  // Each engine keeps its own list.
  const key = `${storageKey}.${engine}`;
  const [rows, setRows] = useState<SearchRow[]>([]);
  const [problem, setProblem] = useState(false);

  // Kept in this browser only, like the plan.
  useEffect(() => {
    setRows([]);
    setProblem(false);
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? '[]');
      if (Array.isArray(saved)) setRows(saved);
    } catch {
      /* a saved list is a convenience only */
    }
  }, [key]);

  function keep(next: SearchRow[]) {
    setRows(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* a saved list is a convenience only */
    }
  }

  async function open(file: File) {
    const found =
      file.size <= MAX_FILE
        ? await readSearches(file.name, new Uint8Array(await file.arrayBuffer()))
        : [];
    setProblem(found.length === 0);
    if (found.length) {
      keep(found.sort((a, b) => b.impressions - a.impressions).slice(0, MAX_KEPT));
    }
  }

  const advice = searchAdvice(rows);
  const lists = [
    { title: t('gsc.unclicked'), hint: t('gsc.unclickedHint'), items: advice.unclicked },
    { title: t('gsc.close'), hint: t('gsc.closeHint'), items: advice.close },
  ];

  return (
    <section className="card space-y-4 p-6">
      <div>
        <h2 className="font-display text-lg font-semibold">{t('gsc.title')}</h2>
        <div className="my-2 flex gap-2">
          {(Object.keys(ENGINES) as Engine[]).map((e) => (
            <button
              key={e}
              type="button"
              aria-pressed={engine === e}
              className={engine === e ? 'btn-primary btn-sm' : 'btn-ghost btn-sm'}
              onClick={() => setEngine(e)}
            >
              {ENGINES[e]}
            </button>
          ))}
        </div>
        <p className="text-sm text-muted">{t(engine === 'bing' ? 'gsc.howBing' : 'gsc.how')}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="btn-ghost btn-sm cursor-pointer">
          {t('gsc.choose')}
          <input
            type="file"
            accept=".zip,.csv"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void open(file);
            }}
          />
        </label>
        {rows.length > 0 && (
          <button type="button" className="btn-ghost btn-sm" onClick={() => keep([])}>
            {t('gsc.clear')}
          </button>
        )}
      </div>
      {problem && (
        <p role="alert" className="text-sm text-red-600">
          {t('gsc.unreadable')}
        </p>
      )}
      {rows.length > 0 && (
        <>
          <p className="text-sm font-semibold">
            {t('gsc.totals', {
              engine: ENGINES[engine],
              clicks: advice.clicks,
              impressions: advice.impressions,
            })}
          </p>
          {lists.every((l) => l.items.length === 0) && (
            <p className="text-sm text-muted">{t('gsc.nothing')}</p>
          )}
          {lists
            .filter((l) => l.items.length > 0)
            .map((list) => (
              <div key={list.title}>
                <h3 className="font-semibold">{list.title}</h3>
                <p className="text-xs text-muted">{list.hint}</p>
                <ul className="mt-2 divide-y divide-slate-100">
                  {list.items.map((r) => {
                    const done = writtenArticle({ title: r.query, keyword: r.query }, articles);
                    return (
                      <li key={r.query} className="flex flex-wrap items-center gap-2 py-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm" dir="auto">
                            {r.query}
                          </p>
                          <p className="text-xs text-muted">
                            {t('gsc.row', {
                              position: r.position.toFixed(1),
                              impressions: r.impressions,
                              clicks: r.clicks,
                            })}
                          </p>
                        </div>
                        {done ? (
                          <Link href={`/studio/${done.id}`} className="btn-ghost btn-sm">
                            {t('gsc.open')}
                          </Link>
                        ) : (
                          canWrite && (
                            <Link
                              href={writeArticleLink(r.query, r.query, { language })}
                              className="btn-ghost btn-sm"
                            >
                              {t('gsc.write')}
                            </Link>
                          )
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
        </>
      )}
    </section>
  );
}
