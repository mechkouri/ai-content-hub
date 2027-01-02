'use client';

import { useMemo } from 'react';
import { useI18n } from '@/lib/i18n';
import { readabilityOf } from '@/lib/readability';

/** Live reading-ease summary of the article being edited: long sentences and walls of text lose readers. */
export function ReadabilityPanel({ article }: { article: unknown }) {
  const { t } = useI18n();
  const r = useMemo(() => readabilityOf(article), [article]);
  if (!r.sentences) return null;
  const dot = r.score >= 80 ? 'bg-green-500' : r.score >= 60 ? 'bg-amber-500' : 'bg-red-500';
  return (
    <section className="card p-4">
      <h2 className="font-display text-sm font-semibold">{t('read.title')}</h2>
      <p className="mt-2 flex items-center gap-2 text-xs font-semibold">
        <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden />
        {t('read.score', { n: r.score })}
      </p>
      <p className="mt-1 text-xs text-muted">{t('read.avg', { n: r.avgSentence })}</p>
      {r.issues.length === 0 ? (
        <p className="mt-2 text-xs text-green-700">{t('read.good')}</p>
      ) : (
        <ul className="mt-2 list-disc space-y-1 ps-4 text-xs text-amber-800">
          {r.issues.map((i) => (
            <li key={i.code}>{t(`read.${i.code}` as const, { n: i.n })}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
