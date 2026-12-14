'use client';

import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import type { MessageKey } from '@/lib/i18n/messages';
import { PlanOrigin, SeoPlan, strategyArticleLink } from '@/lib/seo-plan';

/** The detailed strategies, what competitors cover, and the topics still unanswered. */
export function Strategies({
  plan,
  canWrite,
  from,
}: {
  plan: SeoPlan;
  canWrite: boolean;
  /** The plan's document and language, so its articles are written from them. */
  from: PlanOrigin;
}) {
  const { t } = useI18n();
  const label = (k: string) => t(`play.${k}` as MessageKey);
  const competitors = plan.competitors ?? [];
  return (
    <>
      {plan.strategiesError && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{t('play.failed')}</p>
      )}
      {!!plan.strategies?.length && (
        <section className="card p-6">
          <h2 className="font-display text-lg font-semibold">{t('play.title')}</h2>
          <div className="mt-3 space-y-3">
            {plan.strategies.map((s, i) => (
              <details key={s.name} open={i === 0} className="rounded-xl border border-line p-4">
                <summary className="cursor-pointer font-semibold" dir="auto">
                  {s.name}
                </summary>
                <p className="mt-2 flex flex-wrap gap-2 text-[11px] font-semibold">
                  {[s.type, `effort.${s.effort}`, `when.${s.when}`].map((k) => (
                    <span key={k} className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
                      {label(k)}
                    </span>
                  ))}
                </p>
                {(['goal', 'why'] as const).map(
                  (k) =>
                    s[k] && (
                      <p key={k} className="mt-2 text-sm">
                        <strong>{label(k)}</strong> <span dir="auto">{s[k]}</span>
                      </p>
                    ),
                )}
                <h3 className="mt-3 text-sm font-semibold">{label('steps')}</h3>
                <ol className="mt-1 list-decimal space-y-1 ps-5 text-sm">
                  {s.steps.map((x) => (
                    <li key={x} dir="auto">
                      {x}
                    </li>
                  ))}
                </ol>
                {s.content.length > 0 && (
                  <>
                    <h3 className="mt-3 text-sm font-semibold">{label('content')}</h3>
                    <ul className="mt-1 space-y-1 text-sm">
                      {s.content.map((x) => (
                        <li key={x} className="flex flex-wrap items-center gap-2">
                          <span dir="auto">{x}</span>
                          {canWrite && (
                            <Link
                              href={strategyArticleLink(x, s, from)}
                              className="text-xs font-semibold text-brand underline"
                            >
                              {t('strat.write')}
                            </Link>
                          )}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {s.measure && (
                  <p className="mt-3 text-sm">
                    <strong>{label('measure')}</strong> <span dir="auto">{s.measure}</span>
                  </p>
                )}
              </details>
            ))}
          </div>
        </section>
      )}
      {(competitors.length > 0 || !!plan.gaps?.length) && (
        <section className="card p-6">
          <h2 className="font-display text-lg font-semibold">{t('play.rivals')}</h2>
          {competitors.map((c) => (
            <div key={c.url} className="mt-3 text-sm">
              <p className="break-all text-xs text-muted" dir="ltr">
                {c.url}
              </p>
              {c.error ? (
                <p className="text-amber-800">{t('play.unread')}</p>
              ) : (
                <>
                  <p className="font-semibold" dir="auto">
                    {c.title}
                  </p>
                  <p className="text-slate-600" dir="auto">
                    {[...new Set(c.headings)].join(' · ')}
                  </p>
                </>
              )}
            </div>
          ))}
          {!!plan.gaps?.length && (
            <>
              <h3 className="mt-4 text-sm font-semibold">{t('play.gaps')}</h3>
              <ul className="mt-1 list-disc space-y-1 ps-5 text-sm">
                {plan.gaps.map((g) => (
                  <li key={g} dir="auto">
                    {g}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </>
  );
}
