'use client';

import { useEffect, useState } from 'react';
import { apiFetch, canUseAi, SourceSummary } from '@/lib/api';
import { useApp } from '@/lib/app-context';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';

type Goal = 'leads' | 'sales' | 'traffic';
type Lang = 'fr' | 'ar' | 'en';
interface AdKit {
  google: { headlines: string[]; descriptions: string[] };
  meta: { primaryText: string; headline: string; description: string }[];
  dropped: number;
}

export default function AdsPage() {
  const { currentOrgId, currentRole } = useApp();
  const { t, locale } = useI18n();
  const [sources, setSources] = useState<SourceSummary[] | null>(null);
  const [sourceId, setSourceId] = useState('');
  const [goal, setGoal] = useState<Goal>('leads');
  const [language, setLanguage] = useState<Lang>(locale as Lang);
  const [kit, setKit] = useState<AdKit | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const base = `/organizations/${currentOrgId}`;

  useEffect(() => {
    if (!currentOrgId) return;
    apiFetch<SourceSummary[]>(`${base}/sources`)
      .then((all) => {
        const ready = all.filter((s) => s.status === 'EXTRACTED');
        setSources(ready);
        setSourceId((id) => id || ready[0]?.id || '');
      })
      .catch((e) => setError(describeError(e)));
  }, [currentOrgId, base]);

  async function write() {
    setBusy(true);
    setError('');
    try {
      setKit(
        await apiFetch<AdKit>(`${base}/ads`, {
          method: 'POST',
          body: JSON.stringify({ sourceId, goal, language }),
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
        <h1 className="font-display text-2xl font-semibold">{t('ads.title')}</h1>
        <p className="text-sm text-muted">{t('ads.subtitle')}</p>
      </div>
      {sources && sources.length === 0 && <p className="text-sm text-muted">{t('ads.noDocs')}</p>}
      {sources && sources.length > 0 && (
        <section className="card grid gap-3 p-4 sm:grid-cols-4">
          <label className="block text-sm sm:col-span-2">
            <span className="font-medium">{t('ads.document')}</span>
            <select
              className="input mt-1 w-full"
              value={sourceId}
              onChange={(e) => setSourceId(e.target.value)}
            >
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="font-medium">{t('ads.goal')}</span>
            <select
              className="input mt-1 w-full"
              value={goal}
              onChange={(e) => setGoal(e.target.value as Goal)}
            >
              <option value="leads">{t('ads.goal.leads')}</option>
              <option value="sales">{t('ads.goal.sales')}</option>
              <option value="traffic">{t('ads.goal.traffic')}</option>
            </select>
          </label>
          <label className="block text-sm">
            <span className="font-medium">{t('ads.language')}</span>
            <select
              className="input mt-1 w-full"
              value={language}
              onChange={(e) => setLanguage(e.target.value as Lang)}
            >
              <option value="fr">Français</option>
              <option value="en">English</option>
              <option value="ar">العربية</option>
            </select>
          </label>
          <div className="sm:col-span-4">
            <button
              type="button"
              className="btn-primary"
              disabled={busy || !sourceId || !canUseAi(currentRole)}
              onClick={write}
            >
              {busy ? t('ads.writing') : t('ads.write')}
            </button>
          </div>
        </section>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
      {kit && (
        <div className="space-y-4">
          <section className="card space-y-3 p-4">
            <h2 className="text-sm font-semibold">{t('ads.google')}</h2>
            <Lines title={t('ads.headlines')} lines={kit.google.headlines} max={30} />
            <Lines title={t('ads.descriptions')} lines={kit.google.descriptions} max={90} />
          </section>
          {kit.meta.length > 0 && (
            <section className="card space-y-3 p-4">
              <h2 className="text-sm font-semibold">{t('ads.meta')}</h2>
              {kit.meta.map((m, i) => (
                <div key={i} className="space-y-1 rounded-lg border border-line p-3">
                  <Lines title={t('ads.primary')} lines={[m.primaryText]} max={125} />
                  <Lines title={t('ads.headline')} lines={[m.headline]} max={40} />
                  {m.description && (
                    <Lines title={t('ads.description')} lines={[m.description]} max={30} />
                  )}
                </div>
              ))}
            </section>
          )}
          {kit.dropped > 0 && (
            <p className="text-xs text-muted">{t('ads.dropped', { n: kit.dropped })}</p>
          )}
          <p className="text-xs text-muted">{t('ads.note')}</p>
        </div>
      )}
    </div>
  );
}

/** A list of ad lines, each with its length against the limit and a copy button. */
function Lines({ title, lines, max }: { title: string; lines: string[]; max: number }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState<number | null>(null);
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-muted">{title}</p>
      <ul className="space-y-1">
        {lines.map((l, i) => (
          <li key={i} className="flex items-center justify-between gap-2 text-sm">
            <span className="min-w-0">{l}</span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="text-xs text-muted" dir="ltr">
                {l.length}/{max}
              </span>
              <button
                type="button"
                className="btn-ghost text-xs"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(l);
                    setCopied(i);
                  } catch {
                    // the line stays selectable on the page
                  }
                }}
              >
                {copied === i ? t('ads.copied') : t('ads.copy')}
              </button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
