'use client';

import { ArrowLeft, Printer } from 'lucide-react';
import Link from 'next/link';
import { ReactNode, useEffect, useState } from 'react';
import { useApp } from '@/lib/app-context';
import { useI18n } from '@/lib/i18n';
import { dateLocaleOf, MessageKey } from '@/lib/i18n/messages';
import { SearchRow } from '@/lib/search-data';
import { buildReport, EngineList, readSavedSite, siteKey } from '@/lib/seo-report';

const PAGES_SHOWN = 10;
const ENGINE = { google: 'Google', bing: 'Bing' } as const;

function readJson(key: string) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

/** Everything is kept in this browser, so the report is read from there. */
function load(orgId: string) {
  const lists: EngineList[] = (['google', 'bing'] as const).map((engine) => {
    const key = `aich.searches.${orgId}.${engine}`;
    const saved = readJson(key);
    const rows = Array.isArray(saved) ? saved : saved?.rows;
    const changed = readJson(`${key}.changed`);
    return {
      engine,
      at: saved?.at ?? '',
      rows: Array.isArray(rows) ? rows : [],
      changed: changed && typeof changed === 'object' ? Object.keys(changed) : [],
    };
  });
  const plan = readJson(`aich.seoPlan.${orgId}`)?.plan;
  return buildReport({
    lists,
    site: readSavedSite(localStorage.getItem(siteKey(orgId))),
    plan: plan?.articles ? plan : null,
  });
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card p-6 print:border-0 print:p-0 print:shadow-none">
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line px-5 py-3">
      <p className="text-2xl font-bold">{value}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}

export default function SeoReportPage() {
  const { currentOrgId } = useApp();
  const { t, locale } = useI18n();
  const [report, setReport] = useState<ReturnType<typeof buildReport> | null>(null);
  useEffect(() => {
    if (currentOrgId) setReport(load(currentOrgId));
  }, [currentOrgId]);
  if (!report) return <p className="text-muted">{t('common.loading')}</p>;

  const date = (value: string) => {
    const d = new Date(value);
    return value && !Number.isNaN(d.getTime()) ? d.toLocaleDateString(dateLocaleOf(locale)) : '';
  };
  const site = report.site?.report;
  const number = (n: number) => n.toLocaleString(dateLocaleOf(locale));

  const searches = (title: string, rows: SearchRow[]) =>
    rows.length > 0 && (
      <>
        <h3 className="mt-3 text-sm font-semibold">{title}</h3>
        <ul className="mt-1 space-y-1 text-sm">
          {rows.map((r) => (
            <li key={r.query} className="flex flex-wrap justify-between gap-x-4">
              <span dir="auto">{r.query}</span>
              <span className="text-xs text-muted">
                {t('rep.place', { n: Math.round(r.position) })} · {t('rep.views')}:{' '}
                {number(r.impressions)} · {t('rep.clicks')}: {number(r.clicks)}
              </span>
            </li>
          ))}
        </ul>
      </>
    );

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/seo" className="btn-ghost btn-sm">
          <ArrowLeft size={14} aria-hidden className="rtl:rotate-180" /> {t('rep.back')}
        </Link>
        {!report.empty && (
          <button type="button" className="btn-primary" onClick={() => window.print()}>
            <Printer size={15} aria-hidden /> {t('rep.pdf')}
          </button>
        )}
      </div>

      <header>
        <h1 className="font-display text-[28px] font-semibold leading-tight">{t('rep.title')}</h1>
        {site && (
          <p className="break-all text-sm" dir="ltr">
            {site.url}
          </p>
        )}
        <p className="text-xs text-muted">
          {t('rep.made', { date: date(new Date().toISOString()) })}
        </p>
      </header>

      {report.empty ? (
        <p className="card p-6 text-sm">{t('rep.empty')}</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-3">
            {site && <Figure label={t('rep.siteScore')} value={`${site.score}/100`} />}
            {report.searches.map((s) => (
              <Figure
                key={s.engine}
                label={`${ENGINE[s.engine]} · ${t('rep.clicks')} / ${t('rep.views')}`}
                value={`${number(s.clicks)} / ${number(s.impressions)}`}
              />
            ))}
          </div>

          {!site && <p className="text-sm text-amber-800">{t('rep.noSite')}</p>}
          {report.searches.length === 0 && (
            <p className="text-sm text-amber-800">{t('rep.noSearches')}</p>
          )}

          {site?.blocked && (
            <Part title={t('rep.access')}>
              <p className="mt-2 text-sm">
                {site.blocked.length
                  ? t('geo.blocked', { names: site.blocked.join(', ') })
                  : t('geo.open')}
              </p>
            </Part>
          )}

          {site && (
            <Part title={t('rep.errors')}>
              <p className="text-xs text-muted">
                {t('strat.pagesChecked', { n: site.pages.length })} {date(report.site?.at ?? '')}
              </p>
              {!site.hasSitemap && <p className="mt-2 text-sm">{t('strat.noSitemap')}</p>}
              {site.problems.length === 0 && site.duplicateTitles.length === 0 && (
                <p className="mt-2 text-sm text-ok-ink">{t('strat.siteAllGood')}</p>
              )}
              <ol className="mt-2 divide-y divide-line">
                {site.problems.map((p) => (
                  <li key={p.id} className="break-inside-avoid py-3">
                    <p className="text-sm font-semibold">
                      {t(`site.name.${p.id}` as MessageKey)}{' '}
                      <span className="text-xs font-normal text-muted">
                        {t(`site.impact.${p.impact}` as MessageKey)} ·{' '}
                        {t('strat.onPages', { n: p.pages.length })}
                      </span>
                    </p>
                    <p className="mt-1 text-sm">
                      <strong>{t('rep.how')}:</strong> {t(`how.${p.id}` as MessageKey)}
                    </p>
                    <ul className="mt-1 text-xs text-muted" dir="ltr">
                      {p.pages.slice(0, PAGES_SHOWN).map((u) => (
                        <li key={u} className="break-all">
                          {u}
                        </li>
                      ))}
                    </ul>
                    {p.pages.length > PAGES_SHOWN && (
                      <p className="text-xs text-muted">
                        {t('rep.more', { n: p.pages.length - PAGES_SHOWN })}
                      </p>
                    )}
                  </li>
                ))}
                {site.duplicateTitles.map((d) => (
                  <li key={d.title} className="break-inside-avoid py-3 text-sm">
                    <strong>{t('strat.sameTitle')}</strong> <span dir="auto">{d.title}</span>
                    <ul className="mt-1 text-xs text-muted" dir="ltr">
                      {d.pages.slice(0, PAGES_SHOWN).map((u) => (
                        <li key={u} className="break-all">
                          {u}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            </Part>
          )}

          {report.searches.map((s) => (
            <Part key={s.engine} title={t('rep.searches', { engine: ENGINE[s.engine] })}>
              <p className="text-xs text-muted">{date(s.at)}</p>
              {searches(t('rep.titles'), s.unclicked)}
              {searches(t('rep.close'), s.close)}
              {s.unclicked.length + s.close.length === 0 && (
                <p className="mt-2 text-sm">{t('rep.nothingHere')}</p>
              )}
            </Part>
          ))}

          {(report.strategies.length > 0 || report.gaps.length > 0) && (
            <Part title={t('rep.strategy')}>
              {report.gaps.length > 0 && (
                <>
                  <h3 className="mt-3 text-sm font-semibold">{t('rep.gaps')}</h3>
                  <ul className="mt-1 list-disc ps-5 text-sm">
                    {report.gaps.map((g) => (
                      <li key={g} dir="auto">
                        {g}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {report.strategies.map((s) => (
                <div key={s.name} className="mt-3 break-inside-avoid text-sm" dir="auto">
                  <h3 className="font-semibold">{s.name}</h3>
                  <p>{s.goal}</p>
                  <ul className="mt-1 list-disc ps-5">
                    {s.steps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </Part>
          )}

          {report.articles.length > 0 && (
            <Part title={t('rep.next')}>
              <ol className="mt-2 list-decimal ps-5 text-sm">
                {report.articles.map((a) => (
                  <li key={a.title} dir="auto">
                    {a.title} <span className="text-muted">({a.keyword})</span>
                  </li>
                ))}
              </ol>
            </Part>
          )}

          <Part title={t('rep.habits')}>
            <ul className="mt-2 list-disc space-y-1 ps-5 text-sm">
              {([1, 2, 3, 4, 5] as const).map((n) => (
                <li key={n}>{t(`rep.habit${n}`)}</li>
              ))}
            </ul>
          </Part>
        </>
      )}
    </div>
  );
}
