'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { ContentSummary } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { keepSeo } from '@/lib/use-seo-sync';
import {
  keptSearches,
  readSearches,
  bestAction,
  searchAdvice,
  SearchRow,
  nextSaved,
  SavedSearches,
  searchChanges,
  Changed,
  splitChanged,
} from '@/lib/search-data';
import { writeArticleLink, writtenArticle } from '@/lib/seo-plan';
import { TitleFix } from './title-fix';
import { SearchConnect } from './search-connect';

const MAX_FILE = 5 * 1024 * 1024;

const ENGINES = { google: 'Google', bing: 'Bing' } as const;
type Engine = keyof typeof ENGINES;

const FIRST = 5;

const EMPTY: SavedSearches = { rows: [], at: '' };

function readChanged(key: string): Changed {
  try {
    const saved = JSON.parse(localStorage.getItem(`${key}.changed`) ?? '{}');
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) return saved;
  } catch {
    /* nothing saved */
  }
  return {};
}

/** The first version kept only the rows. A saved list is a convenience: anything unreadable is empty. */
function readSaved(key: string): SavedSearches {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (Array.isArray(saved)) return { rows: saved, at: '' };
    if (Array.isArray(saved?.rows)) return saved;
  } catch {
    /* nothing saved */
  }
  return EMPTY;
}

/** The person's real searches, from their Google or Bing export, and what to do about them. */
export function SearchData({
  orgId,
  website,
  storageKey,
  articles,
  language,
  canWrite,
}: {
  orgId: string;
  /** The website typed in the plan form, to find the page behind a search. */
  website: string;
  storageKey: string;
  articles: ContentSummary[];
  language: string;
  canWrite: boolean;
}) {
  const { t, locale } = useI18n();
  const [engine, setEngine] = useState<Engine>('google');
  // Each engine keeps its own list.
  const keyOf = (e: Engine) => `${storageKey}.${e}`;
  const key = keyOf(engine);
  const [data, setData] = useState<SavedSearches>(EMPTY);
  const [problem, setProblem] = useState(false);
  const [all, setAll] = useState(false);
  // The search whose title is being fixed.
  const [fixing, setFixing] = useState('');

  const [marked, setMarked] = useState<Changed>({});

  // Start on the engine that has a file.
  useEffect(() => {
    const has = (e: Engine) => readSaved(keyOf(e)).rows.length > 0;
    setEngine(!has('google') && has('bing') ? 'bing' : 'google');
  }, [storageKey]);

  // Read from this browser; the account keeps a copy, like the plan.
  useEffect(() => {
    setData(readSaved(key));
    setMarked(readChanged(key));
    setProblem(false);
    setAll(false);
  }, [key]);

  function keep(rows: SearchRow[]) {
    const next = rows.length ? nextSaved(data, rows, new Date().toISOString()) : EMPTY;
    setData(next);
    void keepSeo(orgId, `searches.${engine}`, next);
  }

  function mark(next: Changed) {
    setMarked(next);
    setFixing('');
    void keepSeo(orgId, `searches.${engine}.changed`, next);
  }

  /** Searches read from a connected account are kept like those of a file. */
  function receive(from: Engine, found: SearchRow[]) {
    const next = nextSaved(readSaved(keyOf(from)), keptSearches(found), new Date().toISOString());
    void keepSeo(orgId, `searches.${from}`, next);
    if (from === engine) setData(next);
  }

  async function open(file: File) {
    const found =
      file.size <= MAX_FILE
        ? await readSearches(file.name, new Uint8Array(await file.arrayBuffer()))
        : [];
    setProblem(found.length === 0);
    if (found.length) keep(keptSearches(found));
  }

  const { rows, at, before } = data;
  const changes = before ? searchChanges(rows, before.rows) : null;
  const advice = searchAdvice(rows);
  const { todo, changed } = splitChanged(advice.todo, rows, marked);
  const number = (n: number) => n.toLocaleString(locale);
  const picker = (label: string, className: string) => (
    <label className={`${className} cursor-pointer`}>
      {label}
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
  );

  return (
    <section className="card space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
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
        {rows.length > 0 && (
          <p className="flex flex-wrap items-center gap-3 text-xs text-muted">
            {at && t('gsc.updated', { date: new Date(at).toLocaleDateString(locale) })}
            {picker(t('gsc.change'), 'font-semibold text-brand underline')}
            <button type="button" className="underline" onClick={() => keep([])}>
              {t('gsc.clear')}
            </button>
          </p>
        )}
      </div>

      <SearchConnect
        key={`${orgId}.${engine}`}
        orgId={orgId}
        engine={engine}
        website={website}
        canWrite={canWrite}
        onRows={receive}
        onEngine={setEngine}
      />

      {problem && (
        <p role="alert" className="text-sm text-red-600">
          {t('gsc.unreadable')}
        </p>
      )}

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line p-6 text-center">
          <h2 className="font-display text-lg font-semibold">{t('gsc.title')}</h2>
          <p className="mx-auto mb-4 mt-1 max-w-md text-sm text-muted">
            {t(engine === 'bing' ? 'gsc.howBing' : 'gsc.how')}
          </p>
          {picker(t('gsc.choose'), 'btn-primary inline-flex')}
        </div>
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-3">
            {[
              [t('gsc.views'), advice.impressions, changes?.views],
              [t('gsc.clicks'), advice.clicks, changes?.clicks],
              [t('gsc.searches'), rows.length, changes?.searches],
            ].map(([label, value, change]) => (
              <div key={label} className="rounded-lg bg-slate-100 p-3">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="text-2xl font-semibold">{number(value as number)}</dd>
                {!!change && (
                  <dd
                    className={`text-xs font-semibold ${(change as number) > 0 ? 'text-green-700' : 'text-red-700'}`}
                    dir="ltr"
                  >
                    {(change as number) > 0 ? '+' : ''}
                    {number(change as number)}
                  </dd>
                )}
              </div>
            ))}
          </dl>

          {changes && before && (
            <div className="rounded-xl border border-line p-4">
              <h2 className="font-semibold">
                {before.at
                  ? t('gsc.since', { date: new Date(before.at).toLocaleDateString(locale) })
                  : t('gsc.sinceLast')}
              </h2>
              {changes.up.length + changes.down.length === 0 && (
                <p className="mt-1 text-sm text-muted">{t('gsc.same')}</p>
              )}
              <ul className="mt-2 space-y-1 text-sm">
                {[...changes.up, ...changes.down].map((r) => (
                  <li key={r.query} className="flex justify-between gap-3">
                    <bdi>{r.query}</bdi>
                    <span
                      className={`shrink-0 font-semibold ${r.clicks > 0 ? 'text-green-700' : 'text-red-700'}`}
                    >
                      {t(r.clicks > 0 ? 'gsc.gained' : 'gsc.lost', {
                        count: number(Math.abs(r.clicks)),
                        now: number(r.now),
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {todo.length === 0 ? (
            <p className="text-sm text-muted">{t('gsc.nothing')}</p>
          ) : (
            <div>
              <h2 className="font-semibold">{t('gsc.first')}</h2>
              <ul className="mt-2 divide-y divide-line">
                {(all ? todo : todo.slice(0, FIRST)).map((r) => {
                  const done = writtenArticle({ title: r.query, keyword: r.query }, articles);
                  return (
                    <li key={r.query} className="flex flex-wrap items-center gap-3 py-3">
                      <div className="w-full min-w-0 sm:w-auto sm:flex-1">
                        <p className="font-medium">
                          <bdi>{r.query}</bdi>
                        </p>
                        <p className="text-xs text-muted">
                          {t(r.need === 'title' ? 'gsc.rowTitle' : 'gsc.rowUp', {
                            position: Math.round(r.position),
                            impressions: number(r.impressions),
                            clicks: number(r.clicks),
                          })}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          r.need === 'title'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-green-100 text-green-800'
                        }`}
                      >
                        {t(r.need === 'title' ? 'gsc.needTitle' : 'gsc.needUp')}
                      </span>
                      {canWrite && (
                        <button
                          type="button"
                          className={`btn-sm ${bestAction(r) === 'page' ? 'btn-primary' : 'btn-ghost'}`}
                          aria-expanded={fixing === r.query}
                          onClick={() => setFixing(fixing === r.query ? '' : r.query)}
                        >
                          {t(r.need === 'title' ? 'gsc.fix' : 'gsc.improve')}
                        </button>
                      )}
                      {r.need === 'up' &&
                        (done ? (
                          <Link href={`/studio/${done.id}`} className="btn-ghost btn-sm">
                            {t('gsc.open')}
                          </Link>
                        ) : (
                          canWrite && (
                            <Link
                              href={writeArticleLink(r.query, r.query, { language })}
                              className={`btn-sm ${bestAction(r) === 'article' ? 'btn-primary' : 'btn-ghost'}`}
                            >
                              {t('gsc.write')}
                            </Link>
                          )
                        ))}
                      {canWrite && (
                        <button
                          type="button"
                          className="text-xs font-semibold text-muted underline"
                          onClick={() =>
                            mark({
                              ...marked,
                              [r.query]: { at: new Date().toISOString(), clicks: r.clicks },
                            })
                          }
                        >
                          {t('gsc.iDid')}
                        </button>
                      )}
                      {fixing === r.query && (
                        <TitleFix orgId={orgId} website={website} query={r.query} need={r.need} />
                      )}
                    </li>
                  );
                })}
              </ul>
              {todo.length > FIRST && (
                <button
                  type="button"
                  className="mt-2 text-sm font-semibold text-brand"
                  onClick={() => setAll(!all)}
                >
                  {all ? t('gsc.less') : t('gsc.all', { count: todo.length })}
                </button>
              )}
              <p className="mt-3 text-xs text-muted">
                {t('gsc.legend')} {t('gsc.blue')}
              </p>
            </div>
          )}
          {changed.length > 0 && (
            <div>
              <h2 className="font-semibold">{t('gsc.changedTitle')}</h2>
              <ul className="mt-2 divide-y divide-line">
                {changed.map((r) => (
                  <li key={r.query} className="flex flex-wrap items-center gap-3 py-2">
                    <div className="w-full min-w-0 sm:w-auto sm:flex-1">
                      <p className="font-medium">
                        <bdi>{r.query}</bdi>
                      </p>
                      <p className="text-xs text-muted">
                        {t(r.now === null ? 'gsc.changedGone' : 'gsc.changedRow', {
                          date: new Date(r.at).toLocaleDateString(locale),
                          then: number(r.then),
                          now: number(r.now ?? 0),
                        })}
                      </p>
                    </div>
                    {canWrite && (
                      <button
                        type="button"
                        className="btn-ghost btn-sm"
                        aria-expanded={fixing === r.query}
                        onClick={() => setFixing(fixing === r.query ? '' : r.query)}
                      >
                        {t('gsc.checkChange')}
                      </button>
                    )}
                    {canWrite && (
                      <button
                        type="button"
                        className="text-xs font-semibold text-muted underline"
                        onClick={() => {
                          const { [r.query]: _, ...rest } = marked;
                          mark(rest);
                        }}
                      >
                        {t('gsc.putBack')}
                      </button>
                    )}
                    {/* The full check, so the change can be seen to be on the website. */}
                    {fixing === r.query && (
                      <TitleFix orgId={orgId} website={website} query={r.query} need="up" />
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
