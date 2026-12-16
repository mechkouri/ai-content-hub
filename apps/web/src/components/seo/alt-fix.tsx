'use client';

import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { CodeLines } from './paste-fix';

interface Described {
  total: number;
  pictures: { url: string; alt: string; tag: string | null }[];
}

/** Writes the missing picture descriptions of one page, each with the line to paste. */
export function AltFix({ orgId, url }: { orgId: string; url: string }) {
  const { t, locale } = useI18n();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Described | null>(null);
  const [error, setError] = useState('');

  async function ask() {
    setBusy(true);
    setError('');
    try {
      setResult(
        await apiFetch<Described>(`/organizations/${orgId}/seo/picture-text`, {
          method: 'POST',
          body: JSON.stringify({ website: url, language: locale }),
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
        <Sparkles size={13} aria-hidden /> {busy ? t('alt.working') : t('alt.write')}
      </button>
      {error && <p className="mt-1 text-danger-ink">{error}</p>}
      {result && (
        <div className="mt-2 space-y-3 rounded-lg border border-line bg-surface p-3 text-slate-700">
          {result.pictures.length === 0 && <p>{t('alt.none')}</p>}
          {result.pictures.map((p) => (
            <div key={p.url}>
              <a
                href={p.url}
                target="_blank"
                rel="noreferrer noopener"
                className="break-all underline"
                dir="ltr"
              >
                {p.url.split('/').pop() || p.url}
              </a>
              {p.tag ? (
                <>
                  <p className="font-semibold" dir="auto">
                    {p.alt}
                  </p>
                  <CodeLines code={p.tag} />
                </>
              ) : (
                <p>{t('alt.unread')}</p>
              )}
            </div>
          ))}
          {result.total > result.pictures.length && (
            <p>{t('alt.more', { n: result.total - result.pictures.length })}</p>
          )}
        </div>
      )}
    </div>
  );
}
