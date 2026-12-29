'use client';

import { useEffect, useState } from 'react';
import { apiFetch, canUseAi, SourceSummary } from '@/lib/api';
import { useApp } from '@/lib/app-context';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';

type Kind = 'welcome' | 'nurture' | 'cart' | 'reengage';
type Lang = 'fr' | 'ar' | 'en';
interface Mail {
  afterHours: number;
  subject: string;
  preview: string;
  body: string;
  cta: string;
}
interface Sequence {
  emails: Mail[];
  dropped: number;
}

export default function EmailsPage() {
  const { currentOrgId, currentRole } = useApp();
  const { t, locale } = useI18n();
  const [sources, setSources] = useState<SourceSummary[] | null>(null);
  const [sourceId, setSourceId] = useState('');
  const [type, setType] = useState<Kind>('welcome');
  const [language, setLanguage] = useState<Lang>(locale as Lang);
  const [seq, setSeq] = useState<Sequence | null>(null);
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
      setSeq(
        await apiFetch<Sequence>(`${base}/emails`, {
          method: 'POST',
          body: JSON.stringify({ sourceId, type, language }),
        }),
      );
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(false);
  }

  const when = (hours: number) =>
    hours === 0
      ? t('emails.now')
      : hours < 24
        ? t('emails.afterHours', { n: hours })
        : t('emails.afterDays', { n: Math.round(hours / 24) });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl font-semibold">{t('emails.title')}</h1>
        <p className="text-sm text-muted">{t('emails.subtitle')}</p>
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
            <span className="font-medium">{t('emails.type')}</span>
            <select
              className="input mt-1 w-full"
              value={type}
              onChange={(e) => setType(e.target.value as Kind)}
            >
              <option value="welcome">{t('emails.type.welcome')}</option>
              <option value="nurture">{t('emails.type.nurture')}</option>
              <option value="cart">{t('emails.type.cart')}</option>
              <option value="reengage">{t('emails.type.reengage')}</option>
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
              {busy ? t('ads.writing') : t('emails.write')}
            </button>
          </div>
        </section>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
      {seq && (
        <div className="space-y-3">
          {seq.emails.map((m, i) => (
            <MailCard key={i} mail={m} number={i + 1} when={when(m.afterHours)} />
          ))}
          {seq.dropped > 0 && (
            <p className="text-xs text-muted">{t('emails.dropped', { n: seq.dropped })}</p>
          )}
          <p className="text-xs text-muted">{t('emails.note')}</p>
        </div>
      )}
    </div>
  );
}

function MailCard({ mail, number, when }: { mail: Mail; number: number; when: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const text = `${mail.subject}\n${mail.preview}\n\n${mail.body}\n\n[${mail.cta}]`;
  return (
    <section className="card space-y-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">
          {number}. {when}
        </h2>
        <button
          type="button"
          className="btn-ghost text-xs"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              setCopied(true);
            } catch {
              // the text stays selectable on the page
            }
          }}
        >
          {copied ? t('ads.copied') : t('emails.copyAll')}
        </button>
      </div>
      <p className="text-sm">
        <span className="text-xs text-muted">{t('emails.subject')}: </span>
        <span className="font-medium">{mail.subject}</span>{' '}
        <span className="text-xs text-muted" dir="ltr">
          {mail.subject.length}/50
        </span>
      </p>
      <p className="text-sm text-muted">
        {t('emails.preview')}: {mail.preview}
      </p>
      <p className="whitespace-pre-wrap rounded-lg bg-surface-muted p-3 text-sm">{mail.body}</p>
      <p className="text-sm">
        <span className="text-xs text-muted">{t('emails.button')}: </span>
        <span className="font-medium">{mail.cta}</span>
      </p>
    </section>
  );
}
