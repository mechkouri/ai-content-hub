'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Fragment, useEffect, useState } from 'react';
import { AuthImage } from '@/components/auth-image';
import { apiFetch, ArticleContent, ContentDetail } from '@/lib/api';
import { inlineTokens, viewBlocks } from '@/lib/article-view';
import { useApp } from '@/lib/app-context';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';

/** Bold, italic and links inside a line of text. */
function Inline({ text }: { text: string }) {
  return (
    <>
      {inlineTokens(text).map((tok, i) =>
        tok.type === 'b' ? (
          <strong key={i}>{tok.text}</strong>
        ) : tok.type === 'i' ? (
          <em key={i}>{tok.text}</em>
        ) : tok.type === 'a' ? (
          <a
            key={i}
            href={tok.href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-brand underline"
          >
            {tok.text}
          </a>
        ) : (
          <Fragment key={i}>{tok.text}</Fragment>
        ),
      )}
    </>
  );
}

/** A text of the article: paragraphs, lists and pictures in order. */
function Body({ text, orgId }: { text: string; orgId: string }) {
  return (
    <>
      {viewBlocks(text).map((b, i) => {
        if (b.type === 'img') {
          return (
            <figure key={i} className="my-6">
              <AuthImage
                orgId={orgId}
                assetId={b.assetId}
                alt={b.alt}
                className="h-auto min-h-40 w-full rounded-xl bg-slate-100 object-cover"
              />
              {b.caption && (
                <figcaption className="mt-2 text-center text-xs text-muted">{b.caption}</figcaption>
              )}
            </figure>
          );
        }
        if (b.type === 'p') {
          return (
            <p key={i} className="my-4 whitespace-pre-line leading-8">
              <Inline text={b.text} />
            </p>
          );
        }
        const List = b.type === 'ul' ? 'ul' : 'ol';
        return (
          <List
            key={i}
            className={`my-4 space-y-1.5 ps-6 leading-8 ${b.type === 'ul' ? 'list-disc' : 'list-decimal'}`}
          >
            {b.items.map((item, n) => (
              <li key={n}>
                <Inline text={item} />
              </li>
            ))}
          </List>
        );
      })}
    </>
  );
}

/** The article as readers will see it: no editing tools, with its pictures. */
export default function FinalArticlePage() {
  const { id } = useParams<{ id: string }>();
  const { currentOrgId } = useApp();
  const { t } = useI18n();
  const [detail, setDetail] = useState<ContentDetail | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!currentOrgId) return;
    apiFetch<ContentDetail>(`/organizations/${currentOrgId}/content/${id}`)
      .then(setDetail)
      .catch((e) => setError(describeError(e)));
  }, [currentOrgId, id]);

  if (error) return <p className="text-sm text-danger-ink">{error}</p>;
  if (!detail || !currentOrgId) return <p className="text-sm text-muted">{t('common.loading')}</p>;
  if (detail.piece.kind !== 'ARTICLE')
    return <p className="text-sm text-muted">{t('view.empty')}</p>;

  const a = detail.piece.content as ArticleContent;
  const rtl = detail.piece.language === 'ar';

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={`/studio/${detail.piece.id}`} className="text-sm font-semibold text-brand">
          <span aria-hidden className="rtl:hidden">
            ←
          </span>
          <span aria-hidden className="hidden rtl:inline">
            →
          </span>{' '}
          {t('view.back')}
        </Link>
        <button type="button" className="btn-ghost" onClick={() => window.print()}>
          {t('view.print')}
        </button>
      </div>

      <article
        dir={rtl ? 'rtl' : 'ltr'}
        lang={detail.piece.language}
        className="card px-6 py-8 text-slate-800 sm:px-10"
      >
        <h1 className="font-display text-3xl font-bold leading-tight">{a.h1}</h1>
        {a.excerpt && <p className="mt-3 text-lg text-slate-500">{a.excerpt}</p>}
        <div className="mt-4">
          <Body text={a.introduction} orgId={currentOrgId} />
        </div>
        {a.sections.map((s, i) => (
          <section key={i}>
            <h2 className="mt-10 font-display text-2xl font-semibold">{s.heading}</h2>
            <Body text={s.body} orgId={currentOrgId} />
            {(s.subsections ?? []).map((sub, n) => (
              <div key={n}>
                <h3 className="mt-6 font-display text-xl font-semibold">{sub.heading}</h3>
                <Body text={sub.body} orgId={currentOrgId} />
              </div>
            ))}
          </section>
        ))}
        {a.conclusion && (
          <div className="mt-8">
            <Body text={a.conclusion} orgId={currentOrgId} />
          </div>
        )}
        {a.faq.length > 0 && (
          <section>
            <h2 className="mt-10 font-display text-2xl font-semibold">{t('view.faq')}</h2>
            {a.faq.map((f, i) => (
              <div key={i}>
                <h3 className="mt-5 font-display text-lg font-semibold">{f.question}</h3>
                <Body text={f.answer} orgId={currentOrgId} />
              </div>
            ))}
          </section>
        )}
      </article>
    </div>
  );
}
