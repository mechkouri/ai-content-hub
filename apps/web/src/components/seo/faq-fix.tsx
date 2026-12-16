'use client';

import { HelpCircle } from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { useWritten } from '@/lib/use-written';
import { CodeLines } from './paste-fix';

interface Result {
  faq: { question: string; answer: string }[];
  block: string | null;
}

/** Questions and answers from the page itself: what AI assistants and search engines like to quote. */
export function FaqFix({ orgId, url, keyword }: { orgId: string; url: string; keyword?: string }) {
  const { t, locale } = useI18n();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useWritten<Result>(orgId, 'faq', url, locale, keyword);
  const [error, setError] = useState('');

  async function ask() {
    setBusy(true);
    setError('');
    try {
      setResult(
        await apiFetch<Result>(`/organizations/${orgId}/seo/page-faq`, {
          method: 'POST',
          body: JSON.stringify({ website: url, language: locale, keyword }),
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
        <HelpCircle size={13} aria-hidden /> {busy ? t('faq.working') : t('faq.write')}
      </button>
      {error && <p className="mt-1 text-danger-ink">{error}</p>}
      {result && (
        <div className="mt-2 space-y-2 rounded-lg border border-line bg-surface p-3 text-slate-700">
          {!result.block && <p>{t('faq.none')}</p>}
          {result.faq.map((f) => (
            <div key={f.question} dir="auto">
              <p className="font-semibold">{f.question}</p>
              <p>{f.answer}</p>
            </div>
          ))}
          {result.block && (
            <>
              <p className="font-semibold">{t('faq.paste')}</p>
              <CodeLines code={result.block} />
            </>
          )}
        </div>
      )}
    </div>
  );
}
