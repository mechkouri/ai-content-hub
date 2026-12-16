'use client';

import { useI18n } from '@/lib/i18n';
import { dateLocaleOf, MessageKey } from '@/lib/i18n/messages';
import type { siteChanges } from '@/lib/seo-report';

/** What was fixed and what is new since the last check that gave a different result. */
export function SiteChanges({ changes }: { changes: ReturnType<typeof siteChanges> }) {
  const { t, locale } = useI18n();
  if (!changes) return null;
  const line = (key: 'prog.fixed' | 'prog.added', items: { id: string; pages: number }[]) =>
    items.map((p) => (
      <li key={key + p.id}>
        <strong>{t(key)}:</strong> {t(`site.name.${p.id}` as MessageKey)} (
        {t('strat.onPages', { n: p.pages })})
      </li>
    ));
  return (
    <div className="mt-3 rounded-lg border border-line bg-surface p-3 text-sm">
      <p className="font-semibold">
        {t('prog.score', {
          was: changes.was,
          now: changes.now,
          date: new Date(changes.at).toLocaleDateString(dateLocaleOf(locale)),
        })}
      </p>
      {changes.fixed.length + changes.added.length > 0 && (
        <ul className="mt-1 space-y-0.5">
          {line('prog.fixed', changes.fixed)}
          {line('prog.added', changes.added)}
        </ul>
      )}
    </div>
  );
}
