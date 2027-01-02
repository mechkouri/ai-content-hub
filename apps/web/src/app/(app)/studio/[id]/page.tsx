'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, useRef } from 'react';
import { FacebookEditor, InstagramEditor, LinkedinEditor } from '@/components/studio/editors';
import { FacebookPreview, InstagramPreview, LinkedinPreview } from '@/components/studio/previews';
import { ApprovalBadge, ReviewHistory } from '@/components/studio/approval';
import { PublishPanel } from '@/components/channels/publish-panel';
import { SubmitBox } from '@/components/studio/submit-box';
import { ImagesPanel } from '@/components/studio/images-panel';
import { SlideCarousel } from '@/components/studio/slide-carousel';
import { picturesWanted, slidePost } from '@/lib/design/slides';
import { SocialFromArticle } from '@/components/studio/social-from-article';
import { WebsiteCopy } from '@/components/studio/website-copy';
import { ScheduleBox } from '@/components/studio/schedule-box';
import { PostedBox } from '@/components/studio/posted-box';
import { ArticleDocument } from '@/components/studio/article-document';
import { ArticlePictures } from '@/components/studio/article-pictures';
import { SharePost } from '@/components/studio/share-post';
import { SeoSidebar } from '@/components/studio/seo-sidebar';
import { goBack, remember } from '@/lib/draft-history';
import { ArticleImprover } from '@/components/studio/article-improver';
import { LinkChecker } from '@/components/studio/link-checker';
import { ReadabilityPanel } from '@/components/studio/readability-panel';
import { OriginalityChecker } from '@/components/studio/originality-checker';
import { PipelineSteps } from '@/components/studio/pipeline-steps';
import { StatusBadge } from '@/components/studio/status-badge';
import {
  AnyContent,
  apiFetch,
  ArticleContent,
  canReviewContent,
  canScheduleContent,
  canWriteContent,
  ContentReview,
  CONTENT_KINDS,
  ContentDetail,
  ClaimWarning,
  SeoCheck,
  ContentSummary,
  FacebookContent,
  InstagramContent,
  Lang,
  LANG_LABELS,
  LinkedinContent,
} from '@/lib/api';
import { useApp } from '@/lib/app-context';
import { contentToText, isDirty } from '@/lib/content-text';
import { removeFlagged } from '@/lib/remove-flagged';
import { flaggedLinks } from '@/lib/flagged-links';
import { linkableArticles, sameKeywordArticles } from '@/lib/seo-plan';
import { leavesPage } from '@/lib/unsaved';
import { describeError } from '@/lib/errors';
import { nextToFinish } from '@/lib/stages';
import { useI18n } from '@/lib/i18n';
import type { MessageKey } from '@/lib/i18n/messages';

/** Whether the writer produced an image idea, so "Draw with AI" can work without a description. */
function hasImageIdea(kind: string, content: unknown): boolean {
  const c = content as Record<string, any> | null;
  const idea =
    kind === 'ARTICLE'
      ? c?.featuredImageBrief
      : kind === 'INSTAGRAM'
        ? c?.imageBrief
        : c?.images?.[0]?.brief;
  return typeof idea === 'string' && idea.trim().length > 0;
}

export default function ContentDetailPage() {
  const { id } = useParams<{ id: string }>();
  // A fresh editor for each piece, so one piece's text can never be saved over another.
  return <ContentEditor key={id} />;
}

function ContentEditor() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { currentOrgId, currentRole, memberships, user } = useApp();
  const { t, dateLocale } = useI18n();
  const orgName =
    memberships.find((m) => m.organizationId === currentOrgId)?.organization.name ??
    t('det.yourOrg');
  const canWrite = canWriteContent(currentRole);
  const canReview = canReviewContent(currentRole);
  const canSchedule = canScheduleContent(currentRole);
  const base = `/organizations/${currentOrgId}/content/${id}`;

  const [detail, setDetail] = useState<ContentDetail | null>(null);
  const [beforeRemoval, setBeforeRemoval] = useState<{
    draft: AnyContent;
    removed: number;
  } | null>(null);
  const [draft, setDraft] = useState<AnyContent | null>(null);
  // Versions of the text before each AI change, so one click brings the earlier text back.
  const [history, setHistory] = useState<AnyContent[]>([]);
  const [saved, setSaved] = useState<AnyContent | null>(null);
  const [related, setRelated] = useState<ContentSummary[]>([]);
  const [articles, setArticles] = useState<ContentSummary[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [target, setTarget] = useState('');
  const [reviews, setReviews] = useState<ContentReview[]>([]);
  const [all, setAll] = useState<ContentSummary[]>([]);
  const [comment, setComment] = useState('');
  const [deciding, setDeciding] = useState(false);
  // An article's focus keyword is saved with its text, and drives the SEO checks.
  const [keyword, setKeyword] = useState('');
  const [savedKeyword, setSavedKeyword] = useState('');

  // The id of the piece that has unsaved edits right now, so reloading it does not throw them away.
  const unsavedFor = useRef<string | null>(null);

  // ?slides=1 is added right after a post is written, so its pictures are made at once, and only then.
  const [autoSlides, setAutoSlides] = useState(false);
  // Counts reloads, so the picture list and the carousel stay in step.
  const [reloads, setReloads] = useState(0);
  const [slidesMade, setSlidesMade] = useState(0);
  // ?pictures=1 does the same for an article: its 2 or 3 pictures are drawn and put in the text.
  const [autoPictures, setAutoPictures] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('slides') !== '1' && params.get('pictures') !== '1') return;
    setAutoSlides(params.get('slides') === '1');
    setAutoPictures(params.get('pictures') === '1');
    window.history.replaceState(null, '', window.location.pathname);
  }, []);

  const load = useCallback(async () => {
    if (!currentOrgId) return;
    try {
      const d = await apiFetch<ContentDetail>(base);
      setDetail(d);
      setReloads((n) => n + 1);
      // Adding a picture, scheduling or creating posts reloads the piece: what is being typed must stay.
      const keep = unsavedFor.current === d.piece.id;
      const kw = String(d.piece.options?.primaryKeyword ?? '');
      setSaved(d.piece.content);
      setSavedKeyword(kw);
      if (!keep) {
        setDraft(d.piece.content);
        setKeyword(kw);
      }
      const fromSource = await apiFetch<ContentSummary[]>(
        `/organizations/${currentOrgId}/content?sourceId=${d.piece.sourceId}`,
      );
      setRelated(fromSource);
      // only used for the "next" button, so the page works without it
      apiFetch<ContentSummary[]>(`/organizations/${currentOrgId}/content`)
        .then(setAll)
        .catch(() => setAll([]));
      if (d.piece.kind === 'ARTICLE') {
        // only used for a warning, so the page works without it
        apiFetch<ContentSummary[]>(`/organizations/${currentOrgId}/content?kind=ARTICLE`)
          .then(setArticles)
          .catch(() => setArticles([]));
      }
      setReviews(await apiFetch<ContentReview[]>(`${base}/reviews`));
    } catch (e) {
      setError(describeError(e));
    }
  }, [currentOrgId, base]);

  useEffect(() => {
    load();
  }, [load]);

  const isArticle = detail?.piece.kind === 'ARTICLE';
  const dirty =
    draft !== null &&
    saved !== null &&
    (isDirty(draft, saved) || (isArticle && keyword.trim() !== savedKeyword.trim()));

  unsavedFor.current = dirty ? (detail?.piece.id ?? null) : null;

  // Live check: while editing, ask the server (no AI involved) which details are not in the verified facts,
  // so invented dates, prices and links are highlighted as you type, not only after saving.
  const [live, setLive] = useState<ClaimWarning[] | null>(null);
  const [liveSeo, setLiveSeo] = useState<{ checks: SeoCheck[]; score: number } | null>(null);
  useEffect(() => {
    if (!dirty || !draft || !currentOrgId) {
      setLive(null);
      setLiveSeo(null);
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      apiFetch<{ warnings: ClaimWarning[]; seoChecks?: SeoCheck[]; seoScore?: number }>(
        `${base}/check`,
        {
          method: 'POST',
          body: JSON.stringify({
            content: draft,
            ...(isArticle ? { primaryKeyword: keyword.trim() || null } : {}),
          }),
        },
      )
        .then((r) => {
          if (!current) return;
          setLive(r.warnings);
          setLiveSeo(r.seoChecks ? { checks: r.seoChecks, score: r.seoScore ?? 0 } : null);
        })
        .catch(() => current && setLive(null)); // an unfinished edit may not validate yet: keep the last saved result
    }, 700);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [dirty, draft, keyword, isArticle, currentOrgId, base, reloads]);

  async function confirmLinks(urls: string[]) {
    try {
      // one at a time: each answer is saved on top of the one before
      for (const url of urls) {
        await apiFetch(`${base}/confirm-link`, { method: 'POST', body: JSON.stringify({ url }) });
      }
    } catch (e) {
      setError(describeError(e));
    }
    await load();
  }

  // Warn before leaving with unsaved edits.
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    // Moving to another page of the app does not fire "beforeunload", so ask when a link is clicked.
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!link) return;
      const info = {
        href: link.href,
        target: link.target,
        download: link.hasAttribute('download'),
      };
      if (leavesPage(e, info, window.location.href) && !window.confirm(t('det.leaveConfirm'))) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', handler);
    window.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', handler);
      window.removeEventListener('click', onClick, true);
    };
  }, [dirty, t]);

  async function save() {
    if (!draft) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<ContentDetail>(base, {
        method: 'PATCH',
        body: JSON.stringify({
          content: draft,
          ...(isArticle ? { primaryKeyword: keyword.trim() || null } : {}),
        }),
      });
      setDetail((prev) => ({ ...res, source: prev?.source }));
      setBeforeRemoval(null);
      setDraft(res.piece.content);
      setSaved(res.piece.content);
      const kw = String(res.piece.options?.primaryKeyword ?? '');
      setKeyword(kw);
      setSavedKeyword(kw);
      setLiveSeo(null);
      apiFetch<ContentReview[]>(`${base}/reviews`)
        .then(setReviews)
        .catch(() => undefined);
      setNotice(res.piece.warnings.length ? t('det.savedWarn') : t('det.savedOk'));
    } catch (e) {
      setError(describeError(e));
    }
    setSaving(false);
  }

  async function decide(action: 'submit' | 'withdraw' | 'approve' | 'request-changes') {
    setDeciding(true);
    setError('');
    setNotice('');
    try {
      await apiFetch(`${base}/${action}`, {
        method: 'POST',
        body: JSON.stringify({ comment: comment.trim() || undefined }),
      });
      setComment('');
      await load();
      setNotice(
        action === 'submit'
          ? t('det.submitted')
          : action === 'withdraw'
            ? t('det.withdrawn')
            : action === 'approve'
              ? t('det.approved')
              : t('det.sentBack'),
      );
    } catch (e) {
      setError(describeError(e));
    }
    setDeciding(false);
  }

  async function translate() {
    if (!target) return;
    setTranslating(true);
    setError('');
    try {
      const res = await apiFetch<ContentDetail>(`${base}/translate`, {
        method: 'POST',
        body: JSON.stringify({ language: target }),
      });
      router.push(`/studio/${res.piece.id}`);
    } catch (e) {
      setError(describeError(e));
      setTranslating(false);
    }
  }

  async function remove() {
    if (!confirm(t('det.confirmDelete'))) return;
    try {
      await apiFetch(base, { method: 'DELETE' });
      router.replace('/studio');
    } catch (e) {
      setError(describeError(e));
    }
  }

  async function duplicate() {
    try {
      const res = await apiFetch<{ piece: { id: string } }>(`${base}/duplicate`, {
        method: 'POST',
      });
      router.push(`/studio/${res.piece.id}`);
    } catch (e) {
      setError(describeError(e));
    }
  }

  async function copy() {
    if (!detail || !draft) return;
    try {
      await navigator.clipboard.writeText(contentToText(detail.piece.kind, draft));
      setNotice(t('det.copied'));
    } catch {
      setError(t('det.copyDenied'));
    }
  }

  if (!detail || !draft)
    return <p className="text-sm text-muted">{error || t('common.loading')}</p>;
  const { piece, seoChecks, seoScore, source } = detail;
  const postedAt = (piece.options?.postedAt as string | undefined) ?? null;
  const kind = CONTENT_KINDS.find((k) => k.id === piece.kind)!;
  const nFacts = piece.usedFactIds.length;
  const factsUsed =
    nFacts === 1 ? t('det.step.factsUsed1') : t('det.step.factsUsedN', { n: nFacts });
  const checkLabel = (n: number) => (n === 1 ? t('det.check1') : t('det.checkN', { n }));
  // While there are unsaved edits, show the live verdict; otherwise the saved one.
  const warnings = dirty && live ? live : piece.warnings;
  const siblings = related.filter(
    (p) =>
      p.id !== piece.id &&
      (p.translatedFromId === piece.id ||
        (piece.translatedFromId &&
          (p.id === piece.translatedFromId || p.translatedFromId === piece.translatedFromId))),
  );
  const languagesLeft = Object.keys(LANG_LABELS).filter((l) => l !== piece.language);
  const changeByAi = (next: AnyContent) => {
    if (draft) setHistory((h) => remember(h, draft));
    setDraft(next);
  };
  const undoAi = () => {
    const back = goBack(history);
    if (!back) return;
    setHistory(back.history);
    setDraft(back.draft);
  };
  const props = { warnings, disabled: !canWrite };
  const removable = removeFlagged(
    draft,
    warnings.map((w) => w.value),
  );
  // Instagram, Facebook and LinkedIn all get pictures made from the brand template.
  const carousel = currentOrgId && piece.kind !== 'ARTICLE' && (
    <SlideCarousel
      key={piece.id}
      orgId={currentOrgId}
      contentId={piece.id}
      content={slidePost(piece.kind, draft)}
      canMake={canWrite}
      autoMake={autoSlides && picturesWanted(piece.kind, draft)}
      version={reloads}
      onChanged={async () => {
        setSlidesMade((n) => n + 1);
        await load();
      }}
    />
  );

  // The list may be a moment older than this piece: trust what is open.
  const next = nextToFinish(
    all.map((p) => (p.id === piece.id ? { ...p, approvalStatus: piece.approvalStatus } : p)),
    piece.id,
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/studio" className="text-sm font-semibold text-brand">
          <span aria-hidden className="rtl:hidden">
            ←
          </span>
          <span aria-hidden className="hidden rtl:inline">
            →
          </span>{' '}
          {t('det.back')}
        </Link>
        {next && (
          <Link href={`/studio/${next.id}`} className="btn-ghost btn-sm">
            {t('next.piece', { n: next.left })}
          </Link>
        )}
      </div>

      <section className="card p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-semibold" dir="auto">
              {piece.title}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
              <span>
                {kind.icon} {t(`kind.${piece.kind}` as MessageKey)} ·{' '}
                {LANG_LABELS[piece.language] ?? piece.language}
              </span>
              <StatusBadge status={piece.status} />
              <ApprovalBadge status={piece.approvalStatus} />
              {piece.edited && <span className="text-xs">{t('studio.edited')}</span>}
              {source && (
                <Link href={`/sources/${source.id}`} className="text-brand underline">
                  {t('det.source', { title: source.title })}
                </Link>
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-ghost" onClick={copy}>
              {piece.kind === 'ARTICLE' ? t('det.copyMarkdown') : t('det.copy')}
            </button>
            {piece.kind !== 'ARTICLE' && (
              <SharePost text={() => contentToText(piece.kind, draft)} />
            )}
            {piece.kind === 'ARTICLE' && (
              <Link
                href={`/studio/${piece.id}/view`}
                target="_blank"
                className="btn-ghost"
                title={t('ap.viewHint')}
              >
                {t('ap.view')} ↗
              </Link>
            )}
            {canWrite && (
              <>
                <button className="btn-primary" onClick={save} disabled={saving || !dirty}>
                  {saving ? t('det.saving') : dirty ? t('det.saveChanges') : t('det.saved')}
                </button>
                <button
                  className="btn-ghost"
                  onClick={save}
                  disabled={saving}
                  title={t('det.recheckTitle')}
                >
                  {t('det.recheck')}
                </button>
                <button className="btn-ghost" onClick={duplicate} title={t('det.duplicateTitle')}>
                  {t('det.duplicate')}
                </button>
                <button className="btn-danger" onClick={remove}>
                  {t('common.delete')}
                </button>
              </>
            )}
          </div>
        </div>
        {error && (
          <p className="mt-3 rounded-lg border border-red-200 bg-danger-soft p-3 text-sm text-danger-ink">
            {error}
          </p>
        )}
        {notice && (
          <p className="mt-3 rounded-lg border border-green-200 bg-ok-soft p-3 text-sm text-ok-ink">
            {notice}
          </p>
        )}
        {dirty && (
          <p className="mt-3 rounded-lg bg-slate-100 p-3 text-xs text-slate-600">
            {t('det.unsaved')}
          </p>
        )}
      </section>

      <PipelineSteps
        steps={[
          {
            label: t('det.step.source'),
            detail: source?.title ?? t('det.step.original'),
            state: 'done',
          },
          { label: t('det.step.facts'), detail: factsUsed, state: 'done' },
          {
            label: t('det.step.draft'),
            detail: piece.model ?? t('det.step.aiDraft'),
            state: 'done',
          },
          {
            label: t('det.step.review'),
            detail: warnings.length
              ? checkLabel(warnings.length)
              : piece.approvalStatus === 'APPROVED'
                ? t('approval.APPROVED')
                : piece.approvalStatus === 'IN_REVIEW'
                  ? t('det.step.waiting')
                  : piece.approvalStatus === 'CHANGES_REQUESTED'
                    ? t('approval.CHANGES_REQUESTED')
                    : t('det.step.ready'),
            state: piece.approvalStatus === 'APPROVED' && !warnings.length ? 'done' : 'active',
          },
        ]}
      />

      <div
        className={`grid gap-4 ${
          piece.kind === 'ARTICLE'
            ? 'xl:grid-cols-[340px_minmax(0,1fr)_340px]'
            : 'lg:grid-cols-[1fr_360px]'
        }`}
      >
        {piece.kind === 'ARTICLE' && (
          <div className="min-w-0 xl:order-first">
            <SeoSidebar
              article={draft as ArticleContent}
              onChange={setDraft}
              keyword={keyword}
              onKeyword={setKeyword}
              checks={dirty && liveSeo ? liveSeo.checks : (seoChecks ?? [])}
              score={dirty && liveSeo ? liveSeo.score : (seoScore ?? 0)}
              siteName={orgName}
              language={piece.language}
              disabled={!canWrite}
              live={dirty && !!liveSeo}
              orgId={currentOrgId ?? ''}
              contentId={piece.id}
              rivals={sameKeywordArticles(keyword, piece, articles)}
              linkable={linkableArticles(
                { id: piece.id, language: piece.language, title: piece.title, keyword },
                articles,
              ).map((m) => m.piece)}
            />
            {canWrite && (
              <div className="mt-4">
                <ArticleImprover
                  base={base}
                  article={draft as ArticleContent}
                  onChange={changeByAi}
                />
                {history.length > 0 && (
                  <button type="button" className="btn-ghost btn-sm mt-2" onClick={undoAi}>
                    {t('undoAi.button')}
                  </button>
                )}
              </div>
            )}
            <div className="mt-4">
              <ReadabilityPanel article={draft} />
            </div>
            <div className="mt-4">
              <OriginalityChecker
                orgId={currentOrgId ?? ''}
                contentId={piece.id}
                article={draft as ArticleContent}
              />
            </div>
            <div className="mt-4">
              <LinkChecker
                orgId={currentOrgId ?? ''}
                contentId={piece.id}
                article={draft as ArticleContent}
                disabled={!canWrite}
                onFix={(from, to) =>
                  setDraft((d) =>
                    JSON.parse(
                      JSON.stringify(d)
                        .split(JSON.stringify(from).slice(1, -1))
                        .join(JSON.stringify(to).slice(1, -1)),
                    ),
                  )
                }
              />
            </div>
          </div>
        )}
        <div className="min-w-0 space-y-4">
          {piece.kind === 'ARTICLE' && (
            <ArticleDocument
              value={draft as ArticleContent}
              onChange={setDraft}
              rewriteBase={base}
              onRewrite={(v) => changeByAi(v)}
              {...props}
            />
          )}
          {piece.kind === 'INSTAGRAM' && (
            <InstagramEditor value={draft as InstagramContent} onChange={setDraft} {...props} />
          )}
          {piece.kind === 'FACEBOOK' && (
            <FacebookEditor value={draft as FacebookContent} onChange={setDraft} {...props} />
          )}
          {piece.kind === 'LINKEDIN' && (
            <LinkedinEditor value={draft as LinkedinContent} onChange={setDraft} {...props} />
          )}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          {piece.kind === 'INSTAGRAM' && currentOrgId && (
            <InstagramPreview p={draft as InstagramContent} org={orgName} pictures={carousel} />
          )}
          <section className={`card p-4 ${warnings.length ? 'ring-2 ring-amber-300' : ''}`}>
            {beforeRemoval && dirty && (
              <p role="status" className="mb-2 rounded-lg bg-brand-soft p-3 text-xs">
                {t('det.removedFlagged', { n: beforeRemoval.removed })}{' '}
                <button
                  type="button"
                  className="font-semibold underline"
                  onClick={() => {
                    setDraft(beforeRemoval.draft);
                    setBeforeRemoval(null);
                  }}
                >
                  {t('det.undoRemove')}
                </button>
              </p>
            )}
            <h2 className="text-sm font-display text-base font-semibold">
              {warnings.length ? `⚠ ${checkLabel(warnings.length)}` : `✓ ${t('det.factsMatch')}`}
            </h2>
            {warnings.length === 0 ? (
              <p className="mt-1 text-xs text-muted">{t('det.factsMatchHint')}</p>
            ) : (
              <>
                <p className="mt-1 text-xs text-muted">{t('det.flagHint')}</p>
                {canWrite && removable.removed > 0 && (
                  <button
                    type="button"
                    className="btn-ghost btn-sm mt-2 w-full"
                    onClick={() => {
                      setBeforeRemoval({ draft, removed: removable.removed });
                      setDraft(removable.content);
                    }}
                  >
                    {t('det.removeFlagged', { n: removable.removed })}
                  </button>
                )}
                <ul className="mt-2 space-y-1.5">
                  {warnings.map((w, i) => (
                    <li key={i} className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      {w.message}
                      {flaggedLinks([w]).map((link) => (
                        <span key={link.value} className="mt-1 flex flex-wrap gap-3">
                          <a
                            href={link.href}
                            target="_blank"
                            rel="noopener noreferrer nofollow"
                            className="font-semibold underline"
                          >
                            {t('det.linkOpen')}
                          </a>
                          {canWrite && (
                            <button
                              type="button"
                              className="font-semibold underline"
                              onClick={() => confirmLinks([link.value])}
                            >
                              {t('det.linkOk')}
                            </button>
                          )}
                        </span>
                      ))}
                    </li>
                  ))}
                </ul>
                {canWrite && flaggedLinks(warnings).length > 1 && (
                  <button
                    type="button"
                    className="btn-ghost btn-sm mt-2 w-full"
                    onClick={() => confirmLinks(flaggedLinks(warnings).map((l) => l.value))}
                  >
                    {t('det.linksAllOk', { n: flaggedLinks(warnings).length })}
                  </button>
                )}
              </>
            )}
          </section>

          {piece.kind === 'ARTICLE' && currentOrgId && saved && (
            <ArticlePictures
              language={piece.language}
              key={`pictures-${piece.id}`}
              orgId={currentOrgId}
              contentId={piece.id}
              article={saved as ArticleContent}
              canMake={canWrite}
              auto={autoPictures}
              dirty={dirty}
              onChanged={async () => {
                await load();
                // The featured picture changed too: its box reads the list again.
                setSlidesMade((n) => n + 1);
              }}
            />
          )}

          {currentOrgId && (
            <section className="card p-4">
              <h2 className="text-sm font-display text-base font-semibold">{t('det.pictures')}</h2>
              <div className="mt-2">
                <ImagesPanel
                  // The carousel above adds pictures too; Instagram's list is read again when it does.
                  key={`${piece.id}-${slidesMade}`}
                  orgId={currentOrgId}
                  contentId={piece.id}
                  kind={piece.kind}
                  hasIdea={hasImageIdea(piece.kind, draft)}
                  canEdit={canWrite}
                  canDraw={canWrite}
                  onChanged={load}
                />
              </div>
            </section>
          )}

          {canWrite &&
            canReview &&
            canSchedule &&
            currentOrgId &&
            !postedAt &&
            piece.approvalStatus !== 'APPROVED' && (
              <SubmitBox
                key={`submit-${piece.id}`}
                orgId={currentOrgId}
                base={base}
                kind={piece.kind}
                approvalStatus={piece.approvalStatus}
                blocked={
                  dirty
                    ? t('det.saveBeforeSubmit')
                    : warnings.length
                      ? t('det.fixBeforeSubmit')
                      : ''
                }
                onDone={load}
              />
            )}

          <section className="card p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-display text-base font-semibold">{t('det.approval')}</h2>
              <ApprovalBadge status={piece.approvalStatus} />
            </div>
            {piece.approvalStatus === 'APPROVED' && (
              <p className="mt-1 text-xs text-muted">{t('det.approvedHint')}</p>
            )}
            {(canWrite || canReview) && piece.approvalStatus !== 'APPROVED' && (
              <div className="mt-3 space-y-2">
                <textarea
                  className="input min-h-[64px]"
                  placeholder={
                    piece.approvalStatus === 'IN_REVIEW'
                      ? t('det.commentRequired')
                      : t('det.noteReviewer')
                  }
                  maxLength={1000}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  disabled={deciding}
                />
                {canWrite && piece.approvalStatus !== 'IN_REVIEW' && (
                  <>
                    <button
                      className="btn-primary w-full"
                      onClick={() => decide('submit')}
                      disabled={deciding || dirty || warnings.length > 0}
                    >
                      {t('det.submitReview')}
                    </button>
                    {(dirty || warnings.length > 0) && (
                      <p className="text-[11px] text-amber-700">
                        {dirty ? t('det.saveBeforeSubmit') : t('det.fixBeforeSubmit')}
                      </p>
                    )}
                  </>
                )}
                {piece.approvalStatus === 'IN_REVIEW' && (
                  <>
                    {canReview && (
                      <div className="flex gap-2">
                        <button
                          className="btn-primary flex-1"
                          onClick={() => decide('approve')}
                          disabled={deciding || dirty}
                        >
                          {t('det.approve')}
                        </button>
                        <button
                          className="btn-ghost flex-1"
                          onClick={() => decide('request-changes')}
                          disabled={deciding || dirty || comment.trim().length < 3}
                        >
                          {t('det.requestChanges')}
                        </button>
                      </div>
                    )}
                    {canWrite && (
                      <button
                        className="btn-ghost w-full"
                        onClick={() => decide('withdraw')}
                        disabled={deciding}
                      >
                        {t('det.withdraw')}
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
            <ReviewHistory reviews={reviews} userId={user?.id} />
          </section>

          {piece.approvalStatus === 'APPROVED' && (
            <section className="card space-y-3 p-4">
              {!postedAt && (
                <div>
                  <h2 className="text-sm font-display text-base font-semibold">
                    {t('det.schedule')}
                  </h2>
                  {canSchedule ? (
                    <div className="mt-2">
                      <ScheduleBox base={base} scheduledFor={piece.scheduledFor} onChanged={load} />
                    </div>
                  ) : (
                    <p className="mt-1 text-xs text-muted">
                      {piece.scheduledFor
                        ? t('det.plannedFor', {
                            date: new Date(piece.scheduledFor).toLocaleString(dateLocale),
                          })
                        : t('det.notScheduled')}
                    </p>
                  )}
                </div>
              )}
              {canSchedule && <PostedBox base={base} postedAt={postedAt} onChanged={load} />}
              {!canSchedule && postedAt && (
                <p className="text-sm">
                  {t('posted.on', { date: new Date(postedAt).toLocaleDateString(dateLocale) })}
                </p>
              )}
            </section>
          )}

          {piece.approvalStatus === 'APPROVED' && currentOrgId && (
            <section className="card p-4">
              <h2 className="text-sm font-display text-base font-semibold">{t('det.publish')}</h2>
              <div className="mt-2">
                <PublishPanel
                  orgId={currentOrgId}
                  contentId={piece.id}
                  scheduledFor={piece.scheduledFor}
                  canPublish={canSchedule}
                />
              </div>
            </section>
          )}

          {piece.kind === 'FACEBOOK' && (
            <FacebookPreview p={draft as FacebookContent} org={orgName} pictures={carousel} />
          )}
          {piece.kind === 'LINKEDIN' && (
            <LinkedinPreview p={draft as LinkedinContent} org={orgName} pictures={carousel} />
          )}

          {piece.kind === 'ARTICLE' && currentOrgId && (
            <WebsiteCopy
              key={`web-${piece.id}`}
              orgId={currentOrgId}
              contentId={piece.id}
              article={draft as ArticleContent}
            />
          )}

          {canWrite && piece.kind === 'ARTICLE' && source && currentOrgId && (
            <SocialFromArticle
              key={`social-${piece.id}`}
              orgId={currentOrgId}
              sourceId={source.id}
              title={piece.title}
              language={piece.language as Lang}
              onCreated={load}
            />
          )}

          {canWrite && (
            <section className="card space-y-3 p-4">
              <h2 className="text-sm font-display text-base font-semibold">{t('det.translate')}</h2>
              <p className="text-xs text-muted">{t('det.translateHint')}</p>
              <div className="flex gap-2">
                <select
                  className="input"
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  disabled={translating}
                >
                  <option value="">{t('det.chooseLang')}</option>
                  {languagesLeft.map((l) => (
                    <option key={l} value={l}>
                      {LANG_LABELS[l]}
                    </option>
                  ))}
                </select>
                <button
                  className="btn-primary"
                  onClick={translate}
                  disabled={!target || translating || dirty}
                >
                  {translating ? '…' : t('det.translate')}
                </button>
              </div>
              {dirty && <p className="text-[11px] text-amber-700">{t('det.saveFirst')}</p>}
              {translating && <p className="text-xs text-muted">{t('det.translating')}</p>}
            </section>
          )}

          {siblings.length > 0 && (
            <section className="card p-4">
              <h2 className="text-sm font-display text-base font-semibold">
                {t('det.otherLangs')}
              </h2>
              <ul className="mt-2 space-y-1">
                {siblings.map((p) => (
                  <li key={p.id}>
                    <Link
                      href={`/studio/${p.id}`}
                      className="flex items-center justify-between rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50"
                    >
                      <span>{LANG_LABELS[p.language] ?? p.language}</span>
                      <StatusBadge status={p.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <p className="px-1 text-[11px] text-slate-400">
            {nFacts === 1
              ? t('det.written1', {
                  model: piece.model ?? t('det.modelAi'),
                  date: new Date(piece.createdAt).toLocaleString(dateLocale),
                })
              : t('det.writtenN', {
                  model: piece.model ?? t('det.modelAi'),
                  date: new Date(piece.createdAt).toLocaleString(dateLocale),
                  n: nFacts,
                })}
          </p>
        </aside>
      </div>
    </div>
  );
}
