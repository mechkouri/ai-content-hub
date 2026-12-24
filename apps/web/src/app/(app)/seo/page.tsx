'use client';

import { Check, Download, FileText, ListChecks, PenLine, Search, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { apiFetch, canWriteContent, ContentSummary, LANG_LABELS, Lang } from '@/lib/api';
import { useApp } from '@/lib/app-context';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';
import { keepSeo, useSeoSync } from '@/lib/use-seo-sync';
import type { MessageKey } from '@/lib/i18n/messages';
import { SearchData } from '@/components/seo/search-data';
import { planSearches } from '@/lib/search-data';
import { nextSite, readSavedSite, siteChanges, siteKey } from '@/lib/seo-report';
import { SiteReport } from '@/components/seo/site-report';
import { Strategies } from '@/components/seo/strategies';
import { ContentCalendar } from '@/components/seo/content-calendar';
import { briefLink } from '@/lib/seo-brief';
import { addIdeas, nextBlog } from '@/lib/next-blog';
import { StatusBadge } from '@/components/studio/status-badge';
import {
  fullAddress,
  planToCsv,
  SeoPlan,
  SiteReport as Report,
  writeArticleLink,
  writtenArticle,
} from '@/lib/seo-plan';

// The plan comes first; the searches from Google or Bing are an optional extra that makes it better.
const TABS = ['plan', 'calendar', 'searches'] as const;

export default function SeoPlanPage() {
  const { currentOrgId, currentRole } = useApp();
  const { t, locale } = useI18n();
  const canWrite = canWriteContent(currentRole);
  const [business, setBusiness] = useState('');
  const [location, setLocation] = useState('');
  const [audience, setAudience] = useState('');
  const [website, setWebsite] = useState('');
  const [language, setLanguage] = useState<Lang>(locale as Lang);
  const [sourceId, setSourceId] = useState('');
  const [competitors, setCompetitors] = useState('');
  const [sources, setSources] = useState<{ id: string; title: string }[]>([]);
  useEffect(() => {
    setSources([]);
    setSourceId('');
    if (!currentOrgId) return;
    let stale = false;
    apiFetch<{ id: string; title: string }[]>(`/organizations/${currentOrgId}/sources`)
      .then((list) => !stale && setSources(list))
      .catch(() => {
        /* the plan works without a document */
      });
    return () => {
      stale = true;
    };
  }, [currentOrgId]);
  const [tab, setTab] = useState<(typeof TABS)[number]>('plan');
  const savedInput = useRef<Record<string, unknown> | null>(null);
  const [ideasBusy, setIdeasBusy] = useState(false);
  const [ideasNote, setIdeasNote] = useState('');
  const [plan, setPlan] = useState<SeoPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [report, setReport] = useState<Report | null>(null);
  const [changes, setChanges] = useState<ReturnType<typeof siteChanges>>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState('');
  const storageKey = `aich.seoPlan.${currentOrgId}`;
  const synced = useSeoSync(currentOrgId);

  // The articles already written, to show how far the plan has gone.
  const [articles, setArticles] = useState<ContentSummary[]>([]);
  useEffect(() => {
    setArticles([]);
    if (!currentOrgId) return;
    let stale = false;
    apiFetch<ContentSummary[]>(`/organizations/${currentOrgId}/content?kind=ARTICLE`)
      .then((list) => {
        if (!stale) setArticles(list);
      })
      .catch(() => {
        /* without the list the plan still works */
      });
    return () => {
      stale = true;
    };
  }, [currentOrgId]);

  // The last plan is kept, so leaving the page does not lose it.
  useEffect(() => {
    setPlan(null);
    const kept =
      typeof window === 'undefined'
        ? null
        : readSavedSite(localStorage.getItem(siteKey(currentOrgId ?? '')));
    setReport(kept?.report ?? null);
    setChanges(siteChanges(kept));
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
      if (saved?.plan?.articles) {
        setPlan(saved.plan);
        savedInput.current = saved.input ?? null;
        setBusiness(saved.input.business ?? '');
        setLocation(saved.input.location ?? '');
        setAudience(saved.input.audience ?? '');
        setWebsite(saved.input.website ?? '');
        setSourceId(saved.input.sourceId ?? '');
        setCompetitors((saved.input.competitors ?? []).join('\n'));
        if (saved.input.language) setLanguage(saved.input.language);
      }
    } catch {
      /* a saved plan is a convenience only */
    }
  }, [storageKey, currentOrgId, synced]);

  async function create(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    const site = website.trim();
    const rivals = competitors.split(/\s+/).filter(Boolean).slice(0, 3).map(fullAddress);
    const searches = planSearches(
      ['google', 'bing'].map((engine) => {
        try {
          const saved = JSON.parse(
            localStorage.getItem(`aich.searches.${currentOrgId}.${engine}`) ?? 'null',
          );
          return Array.isArray(saved) ? saved : (saved?.rows ?? []);
        } catch {
          return [];
        }
      }),
    );
    const input = {
      ...(searches.length ? { searches } : {}),
      ...(sourceId ? { sourceId } : {}),
      ...(rivals.length ? { competitors: rivals } : {}),
      business: business.trim(),
      language,
      ...(location.trim() ? { location: location.trim() } : {}),
      ...(audience.trim() ? { audience: audience.trim() } : {}),
      ...(site ? { website: fullAddress(site) } : {}),
    };
    try {
      const result = await apiFetch<SeoPlan>(`/organizations/${currentOrgId}/seo/plan`, {
        method: 'POST',
        body: JSON.stringify(input),
      });
      setPlan(result);
      savedInput.current = input;
      void keepSeo(currentOrgId ?? '', 'seoPlan', { input, plan: result });
    } catch (err) {
      setError(describeError(err));
    }
    setBusy(false);
  }

  /** Asks for more blog ideas, new topics only, and adds them to the plan that is kept. */
  async function moreIdeas() {
    if (!plan || !currentOrgId) return;
    setIdeasBusy(true);
    setIdeasNote('');
    try {
      const r = await apiFetch<{ articles: SeoPlan['articles'] }>(
        `/organizations/${currentOrgId}/seo/more-ideas`,
        {
          method: 'POST',
          body: JSON.stringify({
            business: business.trim(),
            language,
            ...(location.trim() ? { location: location.trim() } : {}),
            ...(audience.trim() ? { audience: audience.trim() } : {}),
            knownTitles: plan.articles.map((a) => a.title).slice(0, 60),
            knownKeywords: plan.articles.map((a) => a.keyword).slice(0, 60),
          }),
        },
      );
      const merged = addIdeas(plan.articles, r.articles);
      if (!merged.added) setIdeasNote(t('ideas.none'));
      else {
        const next = { ...plan, articles: merged.articles };
        setPlan(next);
        void keepSeo(currentOrgId, 'seoPlan', { input: savedInput.current, plan: next });
        setIdeasNote(t('ideas.added', { n: merged.added }));
      }
    } catch (err) {
      setIdeasNote(describeError(err));
    }
    setIdeasBusy(false);
  }

  async function checkSite() {
    setCheckError('');
    setChecking(true);
    setReport(null);
    try {
      const checked = await apiFetch<Report>(`/organizations/${currentOrgId}/seo/audit-site`, {
        method: 'POST',
        body: JSON.stringify({ website: fullAddress(website) }),
      });
      setReport(checked);
      const saved = nextSite(
        readSavedSite(localStorage.getItem(siteKey(currentOrgId ?? ''))),
        checked,
        new Date().toISOString(),
      );
      setChanges(siteChanges(saved));
      void keepSeo(currentOrgId ?? '', 'siteReport', saved);
    } catch (err) {
      setCheckError(describeError(err));
    }
    setChecking(false);
  }

  function exportCsv() {
    if (!plan) return;
    const csv = planToCsv(plan, [
      t('strat.csv.priority'),
      t('strat.csv.title'),
      t('strat.csv.keyword'),
      t('strat.csv.intent'),
      t('strat.csv.outline'),
    ]);
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'seo-plan.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function copy(keyword: string) {
    try {
      await navigator.clipboard.writeText(keyword);
      setCopied(keyword);
      setTimeout(() => setCopied(''), 1500);
    } catch {
      setError(t('det.copyDenied'));
    }
  }

  const failing = plan?.site?.checks.filter((c) => !c.ok) ?? [];
  const passing = plan?.site?.checks.filter((c) => c.ok) ?? [];
  const intent = (i: string) => t(`strat.intent.${i}` as MessageKey);
  const planned = (plan?.articles ?? []).map((a) => ({ ...a, done: writtenArticle(a, articles) }));
  const doneCount = planned.filter((a) => a.done).length;
  const next = nextBlog(planned, (a) => a.done);

  return (
    <div className="space-y-5">
      <section>
        <h1 className="font-display text-[28px] font-semibold leading-tight">{t('strat.title')}</h1>
        <p className="text-sm text-muted">{t('strat.subtitle')}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/seo/report" className="btn-primary btn-sm">
            <FileText size={14} aria-hidden /> {t('rep.open')}
          </Link>
          {canWrite && (
            <Link href="/seo/brief" className="btn-ghost btn-sm">
              <ListChecks size={14} aria-hidden /> {t('brief.title')}
            </Link>
          )}
        </div>
      </section>

      <div className="flex gap-6 border-b border-line" role="tablist">
        {TABS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`-mb-px border-b-2 pb-2 text-sm font-semibold ${
              tab === id ? 'border-brand text-brand' : 'border-transparent text-muted'
            }`}
            onClick={() => setTab(id)}
          >
            {t(`seoTab.${id}`)}
          </button>
        ))}
      </div>

      {/* Every part stays in the page, so changing tab loses nothing that was typed or loaded. */}
      <div hidden={tab !== 'searches'}>
        <SearchData
          key={synced}
          orgId={currentOrgId ?? ''}
          website={website}
          storageKey={`aich.searches.${currentOrgId}`}
          articles={articles}
          language={language}
          canWrite={canWrite}
        />
      </div>

      <div className="space-y-5" hidden={tab !== 'plan'}>
        {plan && (
          <section className="card border-brand/40 p-6">
            <h2 className="font-display text-lg font-semibold">{t('nextBlog.title')}</h2>
            {next ? (
              <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <h3 className="text-base font-semibold" dir="auto">
                    {next.title}
                  </h3>
                  <p className="text-xs text-muted" dir="auto">
                    {t('strat.keyword')} <strong>{next.keyword}</strong>
                  </p>
                  {next.why && (
                    <p className="mt-1 text-sm text-slate-600" dir="auto">
                      {next.why}
                    </p>
                  )}
                </div>
                {canWrite && (
                  <div className="flex flex-wrap gap-2">
                    <Link href={briefLink(next.keyword)} className="btn-ghost btn-sm">
                      <ListChecks size={14} aria-hidden /> {t('brief.prepare')}
                    </Link>
                    <Link
                      href={writeArticleLink(next.title, next.keyword, { sourceId, language })}
                      className="btn-primary btn-sm"
                    >
                      <PenLine size={14} aria-hidden /> {t('strat.write')}
                    </Link>
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-2 text-sm text-slate-600">{t('next.allDone')}</p>
            )}
            {canWrite && (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  disabled={ideasBusy}
                  onClick={moreIdeas}
                >
                  <Sparkles size={14} aria-hidden />{' '}
                  {ideasBusy ? t('common.loading') : t('ideas.more')}
                </button>
                {ideasNote && (
                  <p role="status" className="text-xs text-slate-700">
                    {ideasNote}
                  </p>
                )}
              </div>
            )}
          </section>
        )}
        <details open={!plan} className="space-y-3">
          {plan && (
            <summary className="cursor-pointer text-sm font-semibold text-brand">
              {t('plan.settings')}
            </summary>
          )}
          {canWrite ? (
            <form onSubmit={create} className="card space-y-4 p-6">
              <label className="block text-sm">
                <span className="font-semibold">{t('strat.business')}</span>
                <textarea
                  className="input mt-1"
                  rows={3}
                  required
                  minLength={10}
                  maxLength={600}
                  dir="auto"
                  placeholder={t('strat.businessPh')}
                  value={business}
                  onChange={(e) => setBusiness(e.target.value)}
                  disabled={busy}
                />
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="font-semibold">{t('strat.website')}</span>
                  <input
                    className="input mt-1"
                    dir="ltr"
                    maxLength={2000}
                    placeholder="www.example.com"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    disabled={busy}
                  />
                </label>
                <label className="block text-sm">
                  <span className="font-semibold">{t('strat.location')}</span>
                  <input
                    className="input mt-1"
                    dir="auto"
                    maxLength={100}
                    placeholder={t('strat.locationPh')}
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    disabled={busy}
                  />
                </label>
                <label className="block text-sm">
                  <span className="font-semibold">{t('studio.audience')}</span>
                  <input
                    className="input mt-1"
                    dir="auto"
                    maxLength={150}
                    value={audience}
                    onChange={(e) => setAudience(e.target.value)}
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
                    {Object.entries(LANG_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="font-semibold">{t('play.document')}</span>
                  <select
                    className="input mt-1"
                    value={sourceId}
                    onChange={(e) => setSourceId(e.target.value)}
                    disabled={busy}
                  >
                    <option value="">{t('play.noDocument')}</option>
                    {sources.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                  <Link href="/sources" className="mt-1 inline-block text-xs text-brand underline">
                    {t('play.addDocument')}
                  </Link>
                </label>
                <label className="block text-sm">
                  <span className="font-semibold">{t('play.competitors')}</span>
                  <textarea
                    className="input mt-1"
                    rows={3}
                    dir="ltr"
                    maxLength={2000}
                    placeholder="www.competitor.com"
                    value={competitors}
                    onChange={(e) => setCompetitors(e.target.value)}
                    disabled={busy}
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button className="btn-primary" disabled={busy || business.trim().length < 10}>
                  <Search size={15} aria-hidden /> {busy ? t('strat.working') : t('strat.go')}
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={checking || !website.trim()}
                  onClick={checkSite}
                >
                  {checking ? t('strat.checkingSite') : t('strat.checkSite')}
                </button>
                <p className="text-xs text-muted">{t('strat.cost')}</p>
              </div>
              {checkError && (
                <p className="rounded-lg border border-red-200 bg-danger-soft p-3 text-sm text-danger-ink">
                  {checkError}
                </p>
              )}
              {error && (
                <p className="rounded-lg border border-red-200 bg-danger-soft p-3 text-sm text-danger-ink">
                  {error}
                </p>
              )}
            </form>
          ) : (
            <p className="rounded-lg bg-slate-100 p-3 text-sm text-slate-600">
              {t('studio.readOnly')}
            </p>
          )}
        </details>

        {report && currentOrgId && (
          <SiteReport report={report} orgId={currentOrgId} changes={changes} />
        )}

        {plan && (
          <>
            <section className="card p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <p className="max-w-2xl text-sm" dir="auto">
                  {plan.summary}
                </p>
                <button type="button" className="btn-ghost btn-sm" onClick={exportCsv}>
                  <Download size={14} aria-hidden /> {t('strat.export')}
                </button>
              </div>
              <p className="mt-3 text-xs text-muted">{t('strat.honest')}</p>
            </section>

            {plan.siteError && (
              <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                {t('strat.siteFailed')} {describeError(new Error(plan.siteError))}
              </p>
            )}
            {plan.site && (
              <section className="card p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-display text-lg font-semibold">{t('strat.health')}</h2>
                    <p className="break-all text-xs text-muted" dir="ltr">
                      {plan.site.url}
                    </p>
                  </div>
                  <p className="text-3xl font-bold" aria-label={t('strat.health')}>
                    {plan.site.score}
                    <span className="text-sm font-normal text-muted">/100</span>
                  </p>
                </div>
                {failing.length > 0 ? (
                  <>
                    <h3 className="mt-3 text-sm font-semibold">{t('strat.fixFirst')}</h3>
                    <ol className="mt-2 space-y-2">
                      {failing.map((c) => (
                        <li key={c.id} className="flex gap-2 text-sm">
                          <span
                            className={`mt-0.5 shrink-0 rounded-full px-2 text-[11px] font-semibold ${
                              c.impact === 1
                                ? 'bg-red-100 text-red-800'
                                : c.impact === 2
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {t(`site.impact.${c.impact}` as MessageKey)}
                          </span>
                          <span>{t(`site.${c.id}` as MessageKey, c.params)}</span>
                        </li>
                      ))}
                    </ol>
                  </>
                ) : (
                  <p className="mt-3 text-sm text-ok-ink">{t('strat.allGood')}</p>
                )}
                <p className="mt-3 text-xs text-muted">
                  {t('strat.passed', { ok: passing.length, total: plan.site.checks.length })}
                </p>
              </section>
            )}

            <Strategies plan={plan} canWrite={canWrite} from={{ sourceId, language }} />

            <section className="card p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-semibold">{t('strat.articles')}</h2>
                  <p className="text-xs text-muted">{t('strat.articlesHint')}</p>
                </div>
                {canWrite && (
                  <button
                    type="button"
                    className="btn-ghost btn-sm"
                    disabled={ideasBusy}
                    onClick={moreIdeas}
                  >
                    <Sparkles size={14} aria-hidden />{' '}
                    {ideasBusy ? t('common.loading') : t('ideas.more')}
                  </button>
                )}
              </div>
              {doneCount > 0 && (
                <div className="mt-3">
                  <p className="text-sm font-semibold">
                    {t('strat.progress', { done: doneCount, total: planned.length })}
                  </p>
                  <div
                    className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-200"
                    role="progressbar"
                    aria-valuenow={doneCount}
                    aria-valuemin={0}
                    aria-valuemax={planned.length}
                    aria-label={t('strat.progress', { done: doneCount, total: planned.length })}
                  >
                    <div
                      className="h-full rounded-full bg-brand"
                      style={{ width: `${(doneCount / planned.length) * 100}%` }}
                    />
                  </div>
                </div>
              )}
              <ol className="mt-3 divide-y divide-line">
                {planned.map((a) => (
                  <li
                    key={a.title}
                    className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                        <span className="rounded-full bg-brand-soft px-2 py-0.5 text-brand-dark">
                          {t(`strat.priority.${a.priority}` as MessageKey)}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">
                          {intent(a.intent)}
                        </span>
                        {a.done && <StatusBadge status={a.done.status} />}
                        {a.covered && !a.done && (
                          <span className="rounded-full bg-green-100 px-2 py-0.5 text-green-800">
                            <Check size={11} className="inline" aria-hidden /> {t('strat.covered')}
                          </span>
                        )}
                      </p>
                      <h3 className="mt-1 font-semibold" dir="auto">
                        {a.title}
                      </h3>
                      <p className="text-xs text-muted" dir="auto">
                        {t('strat.keyword')} <strong>{a.keyword}</strong>
                      </p>
                      {a.why && (
                        <p className="mt-1 text-sm text-slate-600" dir="auto">
                          {a.why}
                        </p>
                      )}
                      {a.outline.length > 0 && (
                        <details className="mt-1 text-sm">
                          <summary className="cursor-pointer text-xs font-semibold text-brand">
                            {t('strat.outline')}
                          </summary>
                          <ul className="mt-1 list-disc ps-5 text-slate-600">
                            {a.outline.map((o) => (
                              <li key={o} dir="auto">
                                {o}
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </div>
                    {a.done ? (
                      <Link href={`/studio/${a.done.id}`} className="btn-ghost btn-sm">
                        <Check size={14} aria-hidden /> {t('strat.open')}
                      </Link>
                    ) : (
                      canWrite && (
                        <div className="flex flex-wrap gap-2">
                          <Link href={briefLink(a.keyword)} className="btn-ghost btn-sm">
                            <ListChecks size={14} aria-hidden /> {t('brief.prepare')}
                          </Link>
                          <Link
                            href={writeArticleLink(a.title, a.keyword, { sourceId, language })}
                            className="btn-primary btn-sm"
                          >
                            <PenLine size={14} aria-hidden /> {t('strat.write')}
                          </Link>
                        </div>
                      )
                    )}
                  </li>
                ))}
              </ol>
            </section>

            <section className="card p-6">
              <h2 className="font-display text-lg font-semibold">{t('strat.keywords')}</h2>
              <p className="text-xs text-muted">{t('strat.keywordsHint')}</p>
              <div className="mt-3 grid gap-4 md:grid-cols-2">
                {plan.clusters.map((c) => (
                  <div key={c.name} className="rounded-xl border border-line p-4">
                    <p className="font-semibold" dir="auto">
                      {c.name}
                    </p>
                    <p className="text-xs text-muted">{intent(c.intent)}</p>
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {c.keywords.map((k) => (
                        <li key={k}>
                          <button
                            type="button"
                            dir="auto"
                            onClick={() => copy(k)}
                            className="rounded-full border border-line bg-white px-3 py-1 text-xs hover:border-brand hover:bg-brand-soft"
                          >
                            {copied === k ? t('seo.copied') : k}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>

            {plan.quickWins.length > 0 && (
              <section className="card p-6">
                <h2 className="font-display text-lg font-semibold">{t('strat.wins')}</h2>
                <ul className="mt-2 list-disc space-y-1 ps-5 text-sm">
                  {plan.quickWins.map((w) => (
                    <li key={w} dir="auto">
                      {w}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>

      <div hidden={tab !== 'calendar'}>
        {currentOrgId && (
          <ContentCalendar
            key={currentOrgId}
            orgId={currentOrgId}
            plan={plan}
            language={language}
            documents={sources}
            documentId={sourceId}
            canWrite={canWrite}
          />
        )}
      </div>
    </div>
  );
}
