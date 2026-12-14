'use client';

import Link from 'next/link';
import { useState } from 'react';
import { apiFetch } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import type { MessageKey } from '@/lib/i18n/messages';
import { writeArticleLink } from '@/lib/seo-plan';

interface Side {
  words: number;
  title: boolean;
  h1: boolean;
  subheading: boolean;
  questions: boolean;
  schema: boolean;
}

interface Result {
  mine: Side | null;
  theirs: Side;
  topics: string[];
}

const ROWS = ['words', 'title', 'h1', 'subheading', 'questions', 'schema'] as const;

const fullAddress = (s: string) => (/^https?:\/\//i.test(s) ? s : `https://${s}`);

/** Your page beside the one above you, and what to write to catch up. */
export function Compare({ orgId, url, query }: { orgId: string; url: string; query: string }) {
  const { t, locale } = useI18n();
  const [other, setOther] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function compare() {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      setResult(
        await apiFetch<Result>(`/organizations/${orgId}/seo/compare`, {
          method: 'POST',
          body: JSON.stringify({
            ...(url ? { website: url } : {}),
            competitor: fullAddress(other.trim()),
            query,
          }),
        }),
      );
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(false);
  }

  const cell = (side: Side | null, row: (typeof ROWS)[number]) => {
    if (!side) return '–';
    if (row === 'words') return side.words.toLocaleString(locale);
    return side[row] ? (
      <span className="font-semibold text-green-700">✓</span>
    ) : (
      <span className="font-semibold text-red-700">✗</span>
    );
  };

  // Figures are removed: what is typed as instructions counts as confirmed when the article is checked.
  const instructions = result?.topics.length
    ? `${t('cmp.cover')} ${result.topics.join('; ')}`.replace(/\p{Nd}+/gu, '').slice(0, 500)
    : '';

  return (
    <form
      className="mt-3 border-t border-line pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        void compare();
      }}
    >
      <p className="font-semibold">{t('cmp.title')}</p>
      <p className="text-xs text-muted">
        {t('cmp.how')}{' '}
        <a
          className="underline"
          href={`https://www.google.com/search?q=${encodeURIComponent(query)}`}
          target="_blank"
          rel="noreferrer noopener"
        >
          {t('cmp.see')}
        </a>
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <input
          className="input min-w-0 flex-1"
          dir="ltr"
          maxLength={2000}
          placeholder="https://www.other-site.com/page"
          aria-label={t('cmp.title')}
          value={other}
          onChange={(e) => setOther(e.target.value)}
        />
        <button type="submit" className="btn-ghost btn-sm" disabled={busy || !other.trim()}>
          {busy ? t('con.reading') : t('cmp.go')}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-red-600">
          {error}
        </p>
      )}
      {result && (
        <div className="mt-3 space-y-3">
          <table className="w-full text-start">
            <thead className="text-xs text-muted">
              <tr>
                <th className="text-start font-normal" />
                <th className="text-start font-semibold">{t('cmp.mine')}</th>
                <th className="text-start font-semibold">{t('cmp.theirs')}</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((row) => (
                <tr key={row} className="border-t border-line">
                  <th className="py-1 text-start font-normal">
                    {t((row === 'title' ? 'cmp.title_' : `cmp.${row}`) as MessageKey)}
                  </th>
                  <td>{cell(result.mine, row)}</td>
                  <td>{cell(result.theirs, row)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {result.topics.length > 0 ? (
            <div>
              <p className="font-semibold">{t('cmp.topics')}</p>
              <ul className="list-disc ps-5">
                {result.topics.map((topic) => (
                  <li key={topic} dir="auto">
                    {topic}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-muted">{t('cmp.none')}</p>
          )}
          <Link
            className="btn-primary btn-sm inline-flex"
            href={`${writeArticleLink(query, query, { language: locale })}${
              instructions ? `&${new URLSearchParams({ instructions })}` : ''
            }`}
          >
            {t('cmp.write')}
          </Link>
        </div>
      )}
    </form>
  );
}
