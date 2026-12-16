'use client';

import { AltFix } from '@/components/seo/alt-fix';
import { FaqFix } from '@/components/seo/faq-fix';
import { PageFix } from '@/components/seo/page-fix';
import { BusinessSchemaForm, CodeLines } from '@/components/seo/paste-fix';
import { canonicalTag } from '@/lib/site-fixes';
import { Download } from 'lucide-react';
import { SiteChanges } from '@/components/seo/site-changes';
import { useI18n } from '@/lib/i18n';
import type { MessageKey } from '@/lib/i18n/messages';
import { reportToCsv, SiteReport as Report } from '@/lib/seo-plan';
import type { siteChanges } from '@/lib/seo-report';

const TONE = {
  1: 'bg-red-100 text-red-800',
  2: 'bg-amber-100 text-amber-800',
  3: 'bg-slate-100 text-slate-600',
} as const;

/** Problems the app can write a replacement for. */
const FIXABLE = ['title', 'meta', 'h1'];

function PageList({ urls, orgId, fix }: { urls: string[]; orgId?: string; fix?: string }) {
  return (
    <ul className="mt-1 space-y-0.5">
      {urls.map((u) => (
        <li key={u} className="break-all text-xs text-slate-600" dir="ltr">
          <a href={u} target="_blank" rel="noreferrer noopener" className="hover:underline">
            {u}
          </a>
          {orgId && fix !== 'alt' && fix !== 'questions' && (
            <PageFix orgId={orgId} url={u} heading={fix === 'h1'} />
          )}
          {fix === 'questions' && <FaqFix orgId={orgId ?? ''} url={u} />}
          {fix === 'alt' && <AltFix orgId={orgId ?? ''} url={u} />}
          {fix === 'canonical' && <CodeLines code={canonicalTag(u)} />}
        </li>
      ))}
    </ul>
  );
}

/** What is wrong across the pages that were checked, most important first. */
export function SiteReport({
  report,
  orgId,
  changes,
}: {
  report: Report;
  orgId: string;
  changes: ReturnType<typeof siteChanges>;
}) {
  const { t } = useI18n();

  function download() {
    const csv = reportToCsv(report, {
      header: [t('strat.csv.priority'), t('strat.csv.problem'), t('strat.csv.page')],
      problem: (id) => t(`site.name.${id}` as MessageKey),
      impact: (level) => t(`site.impact.${level}` as MessageKey),
      sameTitle: t('strat.sameTitle'),
    });
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'website-check.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="card p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-semibold">{t('strat.siteReport')}</h2>
          <p className="text-xs text-muted">
            {t('strat.pagesChecked', { n: report.pages.length })}
          </p>
        </div>
        <p className="text-3xl font-bold">
          {report.score}
          <span className="text-sm font-normal text-muted">/100</span>
        </p>
      </div>

      <SiteChanges changes={changes} />

      {(report.problems.length > 0 || report.duplicateTitles.length > 0) && (
        <button type="button" className="btn-ghost btn-sm mt-3" onClick={download}>
          <Download size={14} aria-hidden /> {t('strat.export')}
        </button>
      )}

      {report.blocked && (
        <p
          className={`mt-3 rounded-lg p-3 text-sm ${
            report.blocked.length ? 'bg-red-50 text-red-800' : 'bg-green-50 text-green-800'
          }`}
        >
          {report.blocked.length
            ? t('geo.blocked', { names: report.blocked.join(', ') })
            : t('geo.open')}
        </p>
      )}

      {!report.hasSitemap && (
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          {t('strat.noSitemap')}
        </p>
      )}

      {report.problems.length === 0 && report.duplicateTitles.length === 0 ? (
        <p className="mt-3 text-sm text-ok-ink">{t('strat.siteAllGood')}</p>
      ) : (
        <ol className="mt-3 divide-y divide-line">
          {report.problems.map((p) => (
            <li key={p.id} className="py-2">
              <details>
                <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm">
                  <span className={`rounded-full px-2 text-[11px] font-semibold ${TONE[p.impact]}`}>
                    {t(`site.impact.${p.impact}` as MessageKey)}
                  </span>
                  <span className="font-semibold">{t(`site.name.${p.id}` as MessageKey)}</span>
                  <span className="text-muted">{t('strat.onPages', { n: p.pages.length })}</span>
                </summary>
                {p.id === 'schema' && <BusinessSchemaForm url={report.url} />}
                <PageList
                  urls={p.pages}
                  fix={p.id}
                  orgId={
                    FIXABLE.includes(p.id) || ['alt', 'questions'].includes(p.id)
                      ? orgId
                      : undefined
                  }
                />
              </details>
            </li>
          ))}
          {report.duplicateTitles.map((d) => (
            <li key={d.title} className="py-2">
              <details>
                <summary className="cursor-pointer text-sm">
                  <span className="font-semibold">{t('strat.sameTitle')}</span>{' '}
                  <span className="text-muted" dir="auto">
                    {d.title}
                  </span>
                </summary>
                <PageList urls={d.pages} />
              </details>
            </li>
          ))}
        </ol>
      )}

      {report.unreadable.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-semibold">
            {t('strat.unreadable', { n: report.unreadable.length })}
          </summary>
          <PageList urls={report.unreadable} />
        </details>
      )}
    </section>
  );
}
