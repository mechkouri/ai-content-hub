'use client';

import { useState } from 'react';
import { apiFetch, ArticleContent } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';

interface Result {
  words: number;
  verdict: 'original' | 'similar' | 'copied';
  sourceShare: number;
  matches: { id: string; title: string; share: number; sample: string }[];
}

const DOT = { original: 'bg-green-500', similar: 'bg-amber-500', copied: 'bg-red-500' } as const;
const percent = (n: number) => `${Math.round(n * 100)}%`;

/** Shows whether the article repeats wording found in the user's other articles (duplicate content hurts search ranking). */
export function OriginalityChecker({
  orgId,
  contentId,
  article,
}: {
  orgId: string;
  contentId: string;
  article: ArticleContent;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');

  async function run() {
    setBusy(true);
    setError('');
    try {
      setResult(
        await apiFetch<Result>(`/organizations/${orgId}/content/${contentId}/originality`, {
          method: 'POST',
          body: JSON.stringify({ content: article }),
        }),
      );
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(false);
  }

  return (
    <section className="card p-4">
      <h2 className="font-display text-sm font-semibold">{t('orig.title')}</h2>
      <p className="mt-1 text-xs text-muted">{t('orig.hint')}</p>
      <button type="button" className="btn-ghost btn-sm mt-2" disabled={busy} onClick={run}>
        {busy ? t('orig.checking') : t('orig.check')}
      </button>
      {error && <p className="mt-2 text-xs text-danger-ink">{error}</p>}
      {result && (
        <div className="mt-2 space-y-2 text-xs">
          <p className="flex items-center gap-2 font-semibold">
            <span className={`h-2 w-2 rounded-full ${DOT[result.verdict]}`} aria-hidden />
            {t(`orig.${result.verdict}` as const)}
          </p>
          {result.sourceShare >= 0.6 && (
            <p className="text-amber-800">
              {t('orig.fromSource', { n: percent(result.sourceShare) })}
            </p>
          )}
          <ul className="space-y-2">
            {result.matches.map((m) => (
              <li key={m.id}>
                <a
                  href={`/studio/${m.id}`}
                  className="font-semibold text-brand underline"
                  dir="auto"
                >
                  {m.title}
                </a>{' '}
                <span className="text-slate-500">{t('orig.shared', { n: percent(m.share) })}</span>
                <p className="text-slate-500" dir="auto">
                  “{m.sample}…”
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
