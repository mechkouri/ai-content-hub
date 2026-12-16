'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { pageWrites } from '@/lib/page-writes';
import { PageFix } from './page-fix';

interface Result {
  checks: { id: string; ok: boolean }[];
  words: number;
}

/** What the person's page is missing for this search, in words they can act on. */
export function PageCheck({
  orgId,
  url,
  query,
  auto,
}: {
  orgId: string;
  url: string;
  query: string;
  /** Check at once: the address was found by the app, so nobody is still typing it. */
  auto?: boolean;
}) {
  const { t, locale } = useI18n();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');

  async function ask() {
    setBusy(true);
    setError('');
    try {
      setResult(
        await apiFetch<Result>(`/organizations/${orgId}/seo/check-page`, {
          method: 'POST',
          body: JSON.stringify({ website: url, query }),
        }),
      );
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(false);
  }

  // It is free, so there is nothing to ask before doing it.
  useEffect(() => {
    if (auto) void ask();
  }, []);

  return (
    <div className="mt-2">
      <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={ask}>
        {busy ? t('check.working') : t('check.run')}
      </button>
      {error && <p className="mt-1 text-danger-ink">{error}</p>}
      {result && (
        <div className="mt-2 rounded-lg border border-line bg-surface p-3">
          <p className="font-semibold">
            {result.checks.every((c) => c.ok) ? t('check.allGood') : t('check.todo')}
          </p>
          <ul className="mt-1 space-y-1">
            {[...result.checks]
              .sort((a, b) => Number(a.ok) - Number(b.ok))
              .map((c) => (
                <li key={c.id} className="flex gap-2">
                  <span aria-hidden className={c.ok ? 'text-green-700' : 'text-amber-700'}>
                    {c.ok ? '✓' : '•'}
                  </span>
                  <span className={c.ok ? 'text-muted' : ''}>
                    {t(`check.${c.id}.${c.ok ? 'ok' : 'fix'}` as Parameters<typeof t>[0], {
                      query,
                      words: result.words.toLocaleString(locale),
                    })}
                  </span>
                </li>
              ))}
          </ul>
          {pageWrites(result.checks).map((w) => (
            <PageFix key={w} orgId={orgId} url={url} keyword={query} heading={w === 'heading'} />
          ))}
        </div>
      )}
    </div>
  );
}
