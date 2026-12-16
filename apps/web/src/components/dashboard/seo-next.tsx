'use client';

import { ArrowRight, Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ContentSummary } from '@/lib/api';
import { useApp } from '@/lib/app-context';
import { useI18n } from '@/lib/i18n';
import type { MessageKey } from '@/lib/i18n/messages';
import { writeArticleLink } from '@/lib/seo-plan';
import { loadReport, NextStep, nextSteps } from '@/lib/seo-report';
import { useSeoSync } from '@/lib/use-seo-sync';

/** The three most useful search tasks, from what the SEO page already holds. No AI, no new numbers. */
export function SeoNext({ content }: { content: ContentSummary[] }) {
  const { currentOrgId } = useApp();
  const { t, locale } = useI18n();
  const [report, setReport] = useState<ReturnType<typeof loadReport> | null>(null);
  const synced = useSeoSync(currentOrgId);
  useEffect(() => {
    setReport(currentOrgId ? loadReport(currentOrgId, (key) => localStorage.getItem(key)) : null);
  }, [currentOrgId, synced]);
  if (!report) return null;

  const steps = nextSteps(report, content);
  const show = (s: NextStep): { title: string; detail: string; href: string } => {
    if (s.kind === 'blocked') {
      return { title: t('next.blocked'), detail: s.names, href: '/seo/report' };
    }
    if (s.kind === 'site') {
      return {
        title: t(`site.name.${s.id}` as MessageKey),
        detail: t('strat.onPages', { n: s.pages }),
        href: '/seo/report',
      };
    }
    if (s.kind === 'write') {
      return {
        title: t('next.write'),
        detail: s.title,
        href: writeArticleLink(s.title, s.keyword, { language: locale }),
      };
    }
    return { title: t(`next.${s.kind}`), detail: s.query, href: '/seo' };
  };

  return (
    <section className="card p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold">{t('next.heading')}</h2>
        {!report.empty && (
          <Link href="/seo/report" className="text-sm font-semibold text-brand hover:underline">
            {t('rep.open')}
          </Link>
        )}
      </div>
      {steps.length === 0 ? (
        <div className="rounded-xl bg-surface py-6 text-center text-sm text-muted">
          <p>{t(report.empty ? 'next.start' : 'rep.nothingHere')}</p>
          <Link href="/seo" className="btn-ghost btn-sm mt-2 inline-flex">
            <Search size={14} aria-hidden /> {t('next.open')}
          </Link>
        </div>
      ) : (
        <ol className="space-y-2">
          {steps.map((step, i) => {
            const { title, detail, href } = show(step);
            return (
              <li key={`${step.kind}-${i}`}>
                <Link href={href} className="card card-hover flex items-center gap-3 p-3.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-bold text-brand-dark">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{title}</span>
                    <span className="block truncate text-xs text-muted" dir="auto">
                      {detail}
                    </span>
                  </span>
                  <ArrowRight size={16} className="text-slate-300 rtl:rotate-180" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
