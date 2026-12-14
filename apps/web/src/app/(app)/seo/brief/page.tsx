'use client';

import { AlertTriangle, Check, ChevronDown, Copy, Loader2, PenLine, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { apiFetch, canWriteContent, LANG_LABELS, Lang } from '@/lib/api';
import { useApp } from '@/lib/app-context';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import type { MessageKey } from '@/lib/i18n/messages';
import {
  briefToText,
  outlineText,
  saveBriefHandoff,
  SeoBrief,
  writeBriefLink,
} from '@/lib/seo-brief';

/** Prepares one article before it is written: title, description, related keywords and an outline, all checked. */
export default function BriefPage() {
  const { currentOrgId, currentRole } = useApp();
  const { t, locale } = useI18n();
  const canWrite = canWriteContent(currentRole);
  const [keyword, setKeyword] = useState('');
  const [language, setLanguage] = useState<Lang>(locale as Lang);
  const [rivalUrl, setRivalUrl] = useState('');
  const [rivalTitle, setRivalTitle] = useState('');
  const [rivalSummary, setRivalSummary] = useState('');
  const [business, setBusiness] = useState('');
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<SeoBrief | null>(null);
  const [copied, setCopied] = useState('');

  // "Prepare" on the SEO plan arrives here with the keyword already typed in.
  useEffect(() => {
    const k = new URLSearchParams(window.location.search).get('keyword');
    if (k) setKeyword(k.slice(0, 80));
  }, []);

  async function prepare(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const clean = <T extends string>(v: T) => (v.trim() ? v.trim() : undefined);
      setResult(
        await apiFetch<SeoBrief>(`/organizations/${currentOrgId}/seo/brief`, {
          method: 'POST',
          body: JSON.stringify({
            keyword: keyword.trim(),
            language,
            business: clean(business),
            competitorUrl: clean(rivalUrl),
            competitorTitle: clean(rivalTitle),
            competitorSummary: clean(rivalSummary),
          }),
        }),
      );
    } catch (err) {
      setError(describeError(err));
    }
    setBusy(false);
  }

  async function copy(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      setTimeout(() => setCopied((c) => (c === id ? '' : c)), 1500);
    } catch {
      setError(t('det.copyDenied'));
    }
  }

  const copyButton = (id: string, text: string) => (
    <button type="button" className="btn-ghost btn-sm" onClick={() => copy(id, text)}>
      {copied === id ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}{' '}
      {copied === id ? t('brief.copied') : t('brief.copy')}
    </button>
  );

  const b = result?.brief;
  const failed = result?.checks.filter((c) => !c.ok && !c.soft) ?? [];

  return (
    <div className="space-y-5">
      <section>
        <Link href="/seo" className="text-xs text-muted hover:underline">
          ← {t('brief.back')}
        </Link>
        <h1 className="font-display text-[28px] font-semibold leading-tight">{t('brief.title')}</h1>
        <p className="text-sm text-muted">{t('brief.subtitle')}</p>
      </section>

      {!canWrite ? (
        <p className="card p-6 text-sm text-slate-600">{t('brief.needWrite')}</p>
      ) : (
        <form onSubmit={prepare} className="card space-y-4 p-6">
          <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
            <label className="block text-sm">
              <span className="font-semibold">{t('brief.keyword')}</span>
              <input
                className="input mt-1"
                required
                minLength={2}
                maxLength={80}
                dir="auto"
                placeholder={t('brief.keywordPh')}
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                disabled={busy}
              />
            </label>
            <label className="block text-sm">
              <span className="font-semibold">{t('studio.language')}</span>
              <select
                className="input mt-1"
                value={language}
                onChange={(e) => setLanguage(e.target.value as Lang)}
                disabled={busy}
              >
                {(Object.keys(LANG_LABELS) as Lang[]).map((l) => (
                  <option key={l} value={l}>
                    {LANG_LABELS[l]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block text-sm">
            <span className="font-semibold">{t('brief.rival')}</span>
            <input
              className="input mt-1"
              dir="ltr"
              maxLength={2000}
              placeholder="https://"
              value={rivalUrl}
              onChange={(e) => setRivalUrl(e.target.value)}
              disabled={busy}
            />
            <span className="mt-1 block text-xs text-muted">{t('brief.rivalHelp')}</span>
          </label>
          <button
            type="button"
            className="flex items-center gap-1 text-sm font-semibold text-brand"
            aria-expanded={more}
            onClick={() => setMore((v) => !v)}
          >
            <ChevronDown size={15} aria-hidden className={more ? 'rotate-180' : ''} />{' '}
            {t('brief.more')}
          </button>
          {more && (
            <div className="space-y-4">
              <label className="block text-sm">
                <span className="font-semibold">{t('brief.rivalTitle')}</span>
                <input
                  className="input mt-1"
                  dir="auto"
                  maxLength={200}
                  value={rivalTitle}
                  onChange={(e) => setRivalTitle(e.target.value)}
                  disabled={busy}
                />
              </label>
              <label className="block text-sm">
                <span className="font-semibold">{t('brief.rivalSummary')}</span>
                <textarea
                  className="input mt-1"
                  rows={2}
                  dir="auto"
                  maxLength={600}
                  value={rivalSummary}
                  onChange={(e) => setRivalSummary(e.target.value)}
                  disabled={busy}
                />
              </label>
              <label className="block text-sm">
                <span className="font-semibold">{t('brief.business')}</span>
                <textarea
                  className="input mt-1"
                  rows={3}
                  dir="auto"
                  maxLength={600}
                  value={business}
                  onChange={(e) => setBusiness(e.target.value)}
                  disabled={busy}
                />
              </label>
            </div>
          )}
          <button
            type="submit"
            className="btn-primary"
            disabled={busy || keyword.trim().length < 2}
          >
            {busy ? (
              <>
                <Loader2 size={15} aria-hidden className="animate-spin" /> {t('brief.busy')}
              </>
            ) : (
              <>
                <Sparkles size={15} aria-hidden /> {t('brief.go')}
              </>
            )}
          </button>
          {error && (
            <p role="alert" className="text-sm text-danger-ink">
              {error}
            </p>
          )}
        </form>
      )}

      {result && b && (
        <div className="space-y-4">
          {result.competitorError && (
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              {t('brief.rivalFailed', { error: result.competitorError })}
            </p>
          )}
          <section className="card space-y-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold">
                {failed.length === 0 ? t('brief.allMet') : t('brief.notMet')}
              </h2>
              <div className="flex flex-wrap gap-2">
                {copyButton(
                  'all',
                  briefToText(b, result.keyword, {
                    keyword: t('brief.keyword'),
                    title: t('brief.rTitle'),
                    description: t('brief.rMeta'),
                    related: t('brief.rRelated'),
                    outline: t('brief.rOutline'),
                  }),
                )}
                <Link
                  href={writeBriefLink(b.title, result.keyword)}
                  onClick={() => saveBriefHandoff(window.sessionStorage, result.keyword, b)}
                  className="btn-primary btn-sm"
                >
                  <PenLine size={14} aria-hidden /> {t('brief.write')}
                </Link>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{t('brief.rTitle')}</h3>
                {copyButton('title', b.title)}
              </div>
              <p dir="auto" className="mt-1 text-base font-semibold text-brand">
                {b.title}
              </p>
              <p className="text-xs text-muted">{t('brief.chars', { n: b.title.length })}</p>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{t('brief.rMeta')}</h3>
                {copyButton('meta', b.metaDescription)}
              </div>
              <p dir="auto" className="mt-1 text-sm">
                {b.metaDescription}
              </p>
              <p className="text-xs text-muted">
                {t('brief.chars', { n: b.metaDescription.length })}
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{t('brief.rRelated')}</h3>
                {copyButton('related', b.relatedKeywords.join(', '))}
              </div>
              <ul className="mt-1 flex flex-wrap gap-2">
                {b.relatedKeywords.map((k) => (
                  <li key={k} dir="auto" className="rounded-full bg-slate-100 px-3 py-1 text-sm">
                    {k}
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{t('brief.rOutline')}</h3>
                {copyButton('outline', outlineText(b.outline))}
              </div>
              <ol className="mt-1 space-y-1 text-sm">
                {b.outline.map((h, i) => (
                  <li
                    key={i}
                    dir="auto"
                    className={h.level === 3 ? 'ms-6 text-slate-600' : 'font-semibold'}
                  >
                    <span className="me-2 text-xs text-muted">H{h.level}</span>
                    {h.heading}
                  </li>
                ))}
              </ol>
            </div>
            <p className="text-xs text-muted">{t('brief.facts')}</p>
          </section>

          <section className="card p-6">
            <h2 className="mb-2 text-sm font-bold">{t('brief.checks')}</h2>
            <ul className="space-y-1 text-sm">
              {result.checks.map((c) => (
                <li key={c.id} className="flex items-start gap-2">
                  {c.ok ? (
                    <Check size={15} aria-hidden className="mt-0.5 shrink-0 text-green-600" />
                  ) : (
                    <AlertTriangle
                      size={15}
                      aria-hidden
                      className="mt-0.5 shrink-0 text-amber-600"
                    />
                  )}
                  <span className={c.ok ? '' : 'text-amber-800'}>
                    {t(`brief.c.${c.id}` as MessageKey)}
                    {!c.ok && c.soft ? ` (${t('brief.tip')})` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
