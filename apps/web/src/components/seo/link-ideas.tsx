'use client';

import { Link2 } from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { useWritten } from '@/lib/use-written';
import { CodeLines } from './paste-fix';

interface Result {
  checked: number;
  linking: number;
  suggestions: { url: string; title: string; sentence: string }[];
}

/** Which of the person's own pages should link to this one, and in which sentence. */
export function LinkIdeas({ orgId, url, query }: { orgId: string; url: string; query: string }) {
  const { t, locale } = useI18n();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useWritten<Result>(orgId, 'links', url, locale, query);
  const [error, setError] = useState('');

  async function ask() {
    setBusy(true);
    setError('');
    try {
      setResult(
        await apiFetch<Result>(`/organizations/${orgId}/seo/internal-links`, {
          method: 'POST',
          body: JSON.stringify({ website: url, query }),
        }),
      );
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(false);
  }

  return (
    <div className="mb-2 mt-1 break-normal" dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={ask}>
        <Link2 size={13} aria-hidden /> {busy ? t('links.working') : t('links.find')}
      </button>
      {error && <p className="mt-1 text-danger-ink">{error}</p>}
      {result && (
        <div className="mt-2 space-y-3 rounded-lg border border-line bg-surface p-3 text-slate-700">
          <p>{t('links.summary', { checked: result.checked, linking: result.linking })}</p>
          {result.suggestions.length === 0 && <p>{t('links.none')}</p>}
          {result.suggestions.length > 0 && <p className="font-semibold">{t('links.how')}</p>}
          {result.suggestions.map((s) => (
            <div key={s.url}>
              <a
                href={s.url}
                target="_blank"
                rel="noreferrer noopener"
                className="font-semibold underline"
                dir="auto"
              >
                {s.title || s.url}
              </a>
              <p className="text-muted" dir="auto">
                “{s.sentence}”
              </p>
            </div>
          ))}
          {result.suggestions.length > 0 && <CodeLines code={url} />}
        </div>
      )}
    </div>
  );
}
