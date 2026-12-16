'use client';

import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { cutForSearch, searchAddress } from '@/lib/search-preview';
import { useWritten } from '@/lib/use-written';

interface Suggestion {
  titles: string[];
  descriptions: string[];
  tags: string | null;
  headings?: string[];
  headingTag?: string | null;
}

/** Turns a "title is wrong" finding into text the client can paste. */
export function PageFix({
  orgId,
  url,
  keyword,
  heading,
}: {
  orgId: string;
  url: string;
  /** The search the new title should answer. */
  keyword?: string;
  /** The page needs a main heading rather than a title and description. */
  heading?: boolean;
}) {
  const { t, locale } = useI18n();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useWritten<Suggestion>(
    orgId,
    heading ? 'heading' : 'title',
    url,
    keyword,
  );
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  async function ask() {
    setBusy(true);
    setError('');
    try {
      setResult(
        await apiFetch<Suggestion>(`/organizations/${orgId}/seo/page-snippet`, {
          method: 'POST',
          body: JSON.stringify({ website: url, language: locale, keyword }),
        }),
      );
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(false);
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError(t('det.copyDenied'));
    }
  }

  const list = (label: string, items: string[]) =>
    items.length > 0 && (
      <div>
        <p className="font-semibold">{label}</p>
        <ul className="list-disc ps-5">
          {items.map((i) => (
            <li key={i} dir="auto">
              {i}
            </li>
          ))}
        </ul>
      </div>
    );

  const titles = (heading ? result?.headings : result?.titles) ?? [];
  const descriptions = (heading ? [] : result?.descriptions) ?? [];
  const tags = (heading ? result?.headingTag : result?.tags) ?? null;

  return (
    <div className="mb-2 mt-1 break-normal" dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={ask}>
        <Sparkles size={13} aria-hidden />{' '}
        {busy ? t('fix.working') : t(heading ? 'fix.suggestH1' : 'fix.suggest')}
      </button>
      {error && <p className="mt-1 text-danger-ink">{error}</p>}
      {result && (
        <div className="mt-2 space-y-2 rounded-lg border border-line bg-surface p-3 text-slate-700">
          {!titles.length && !descriptions.length && <p>{t('fix.none')}</p>}
          {list(t(heading ? 'fix.headings' : 'fix.titles'), titles)}
          {list(t('fix.descriptions'), descriptions)}
          {!!titles.length && !!descriptions.length && (
            <div>
              <p className="font-semibold">{t('fix.preview')}</p>
              <div className="mt-1 max-w-xl rounded-lg border border-line bg-white p-3" dir="auto">
                <p className="truncate text-xs text-muted" dir="ltr">
                  {searchAddress(url)}
                </p>
                <p className="text-lg leading-snug text-[#1a0dab]">{cutForSearch(titles[0], 60)}</p>
                <p className="text-sm text-slate-600">{cutForSearch(descriptions[0], 155)}</p>
              </div>
            </div>
          )}
          {tags && (
            <div>
              <p className="font-semibold">{t(heading ? 'fix.pasteH1' : 'fix.paste')}</p>
              <pre
                className="mt-1 overflow-x-auto whitespace-pre-wrap break-words rounded bg-slate-900 p-2 text-[11px] text-slate-100"
                dir="ltr"
              >
                {tags}
              </pre>
              <button type="button" className="btn-ghost btn-sm mt-1" onClick={() => copy(tags)}>
                {copied ? t('seo.copied') : t('fix.copy')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
