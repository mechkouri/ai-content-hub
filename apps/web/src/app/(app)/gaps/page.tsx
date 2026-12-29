'use client';

import { useState } from 'react';
import { apiFetch, canUseAi } from '@/lib/api';
import { useApp } from '@/lib/app-context';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';

interface Gap {
  title: string;
  keyword: string;
  why: string;
  evidenceUrl: string;
}
interface Result {
  gaps: Gap[];
  checked: number;
}

export default function GapsPage() {
  const { currentOrgId, currentRole } = useApp();
  const { t, locale } = useI18n();
  const [urls, setUrls] = useState(['', '', '']);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState<number | null>(null);
  const filled = urls.map((u) => u.trim()).filter(Boolean);

  async function find() {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      setResult(
        await apiFetch<Result>(`/organizations/${currentOrgId}/content-gaps`, {
          method: 'POST',
          body: JSON.stringify({
            competitors: filled.map((u) => (/^https?:\/\//i.test(u) ? u : `https://${u}`)),
            language: locale,
          }),
        }),
      );
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl font-semibold">{t('gaps.title')}</h1>
        <p className="text-sm text-muted">{t('gaps.subtitle')}</p>
      </div>
      <section className="card space-y-3 p-4">
        <p className="text-sm font-medium">{t('gaps.competitors')}</p>
        {urls.map((u, i) => (
          <input
            key={i}
            className="input w-full"
            dir="ltr"
            inputMode="url"
            placeholder="https://example.com"
            value={u}
            onChange={(e) => setUrls(urls.map((x, j) => (j === i ? e.target.value : x)))}
          />
        ))}
        <button
          type="button"
          className="btn-primary"
          disabled={busy || !filled.length || !canUseAi(currentRole)}
          onClick={find}
        >
          {busy ? t('gaps.finding') : t('gaps.find')}
        </button>
      </section>
      {error && <p className="text-sm text-red-700">{error}</p>}
      {result && (
        <div className="space-y-3">
          <p className="text-xs text-muted">{t('gaps.checked', { n: result.checked })}</p>
          {result.gaps.length === 0 && <p className="text-sm">{t('gaps.none')}</p>}
          {result.gaps.map((g, i) => (
            <section key={i} className="card space-y-1 p-4">
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-sm font-semibold">{g.title}</h2>
                <button
                  type="button"
                  className="btn-ghost shrink-0 text-xs"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(g.title);
                      setCopied(i);
                    } catch {
                      // the title stays selectable
                    }
                  }}
                >
                  {copied === i ? t('ads.copied') : t('gaps.copy')}
                </button>
              </div>
              <p className="text-sm text-muted">{g.why}</p>
              <p className="text-xs text-muted">
                {t('gaps.keyword')}: <span className="font-medium">{g.keyword}</span> ·{' '}
                {t('gaps.proof')}:{' '}
                <a
                  className="underline"
                  dir="ltr"
                  href={g.evidenceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {g.evidenceUrl}
                </a>
              </p>
            </section>
          ))}
          <p className="text-xs text-muted">{t('gaps.note')}</p>
        </div>
      )}
    </div>
  );
}
